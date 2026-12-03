#!/usr/bin/env python3

import argparse
from dataclasses import dataclass, field
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import logging
import os
from pathlib import Path
import re
import secrets
import shutil
import signal
import subprocess
from threading import Lock
import time
from urllib.parse import urlsplit


HOST = "127.0.0.1"
PORT = 8765
SESSION_PATH = "/api/device-admin/session"
ACTIONS_PATH = "/api/device-admin/actions"
PIN_PATTERN = re.compile(r"[0-9]{4}")
SESSION_SECONDS = 120
POWER_ACTION_DELAY_SECONDS = 3
MAX_REQUEST_BYTES = 1024
CHROMIUM_STARTUP_CHECK_SECONDS = 1


@dataclass(frozen=True)
class Config:
    url: str
    origin: str
    pin: str = field(repr=False)

    @classmethod
    def load(cls, path: Path):
        with path.open(encoding="utf-8") as config_file:
            if os.fstat(config_file.fileno()).st_mode & 0o077:
                raise ValueError("Restrict the kiosk configuration to its owner (chmod 600).")
            data = json.load(config_file)

        if not isinstance(data, dict):
            raise ValueError("The kiosk configuration must be a JSON object.")

        url, pin = data.get("url"), data.get("pin")
        if not isinstance(pin, str) or not PIN_PATTERN.fullmatch(pin):
            raise ValueError("Set pin to a string of four digits.")
        if not isinstance(url, str):
            raise ValueError("Set url to the deployed user application's HTTPS URL.")

        parsed = urlsplit(url)
        if parsed.scheme != "https" or not parsed.hostname or parsed.username is not None:
            raise ValueError("The kiosk URL must be an HTTPS URL without credentials.")

        hostname = parsed.hostname
        authority = f"[{hostname}]" if ":" in hostname else hostname.encode("idna").decode("ascii")
        origin = f"https://{authority}"
        if parsed.port not in (None, 443):
            origin += f":{parsed.port}"
        return cls(url, origin, pin)


class AdminSession:
    def __init__(self, pin: str):
        self.pin = pin
        self.token = ""
        self.expires_at = 0.0

    def authenticate(self, pin: str):
        if not secrets.compare_digest(self.pin, pin):
            return HTTPStatus.UNAUTHORIZED, None

        self.token = secrets.token_urlsafe(32)
        self.expires_at = time.monotonic() + SESSION_SECONDS
        return HTTPStatus.OK, {"token": self.token}

    def allows(self, authorization: str) -> bool:
        return (
            time.monotonic() < self.expires_at
            and authorization.isascii()
            and secrets.compare_digest(authorization, f"Bearer {self.token}")
        )

    def clear(self):
        self.token = ""
        self.expires_at = 0.0


class Chromium:
    def __init__(self, executable: str, url: str, profile: Path, extra_args: tuple[str, ...] = ()):
        self.executable = executable
        self.url = url
        self.profile = profile
        self.extra_args = extra_args
        self.process: subprocess.Popen | None = None
        self.is_kiosk = True

        if os.environ.get("WAYLAND_DISPLAY"):
            self.platform = "wayland"
        elif os.environ.get("DISPLAY"):
            self.platform = "x11"
        else:
            raise ValueError("No desktop display found. Run the launcher from the Pi desktop or its autostart.")

    def start(self, kiosk: bool):
        self.profile.mkdir(parents=True, exist_ok=True, mode=0o700)
        command = [
            self.executable,
            f"--user-data-dir={self.profile}",
            f"--ozone-platform={self.platform}",
            "--no-first-run",
            "--no-default-browser-check",
            *self.extra_args,
        ]
        if kiosk:
            command.append("--kiosk")
        command.append(self.url)

        self.process = subprocess.Popen(command, start_new_session=True)
        try:
            exit_code = self.process.wait(timeout=CHROMIUM_STARTUP_CHECK_SECONDS)
        except subprocess.TimeoutExpired:
            self.is_kiosk = kiosk
            logging.info("Started Chromium in %s mode using %s", "kiosk" if kiosk else "windowed", self.platform)
        else:
            self.process = None
            raise OSError(f"Chromium exited during startup in {self.platform} mode (exit code {exit_code}).")

    def stop(self):
        process, self.process = self.process, None
        if process is None or process.poll() is not None:
            return

        process.terminate()
        try:
            process.wait(timeout=4)
        except subprocess.TimeoutExpired:
            try:
                os.killpg(process.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            process.wait()

    def toggle(self):
        previous_mode = self.is_kiosk
        self.stop()
        try:
            self.start(not previous_mode)
        except OSError:
            logging.exception("Chromium mode switch failed. Restoring the previous mode.")
            self.start(previous_mode)


def schedule_power_action(action: str):
    scheduled_usec = time.time_ns() // 1000 + POWER_ACTION_DELAY_SECONDS * 1_000_000
    subprocess.run(
        [
            "busctl", "--system", "--allow-interactive-authorization=no", "--timeout=5s", "call",
            "org.freedesktop.login1", "/org/freedesktop/login1", "org.freedesktop.login1.Manager",
            "ScheduleShutdown", "st", action, str(scheduled_usec),
        ],
        check=True, timeout=6, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True,
    )


class KioskAdminServer(ThreadingHTTPServer):
    daemon_threads = False

    def __init__(self, config: Config, chromium: Chromium):
        self.origin = config.origin
        self.session = AdminSession(config.pin)
        self.chromium = chromium
        self.lock = Lock()
        self.power_pending_until = 0.0
        super().__init__((HOST, PORT), KioskAdminHandler)


class KioskAdminHandler(BaseHTTPRequestHandler):
    server: KioskAdminServer
    timeout = 5

    def reply(self, status: HTTPStatus, data=None, *, cors=True):
        self.send_response(status)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Vary", "Origin")
        if cors:
            self.send_header("Access-Control-Allow-Origin", self.server.origin)
        if status == HTTPStatus.NO_CONTENT:
            self.send_header("Access-Control-Allow-Methods", "POST")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
            self.end_headers()
            return

        body = json.dumps(data).encode("utf-8") if data is not None else b""
        if body:
            self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if body:
            self.wfile.write(body)

    def check_request(self) -> bool:
        expected_host = f"{HOST}:{PORT}"
        hosts = self.headers.get_all("Host", [])
        origins = self.headers.get_all("Origin", [])
        if hosts != [expected_host] or origins != [self.server.origin]:
            self.log_error(
                "Host or Origin rejected: Host=%r (expected %r), Origin=%r (expected %r)",
                hosts, expected_host, origins, self.server.origin,
            )
            self.reply(HTTPStatus.FORBIDDEN, cors=False)
            return False
        if self.path not in (SESSION_PATH, ACTIONS_PATH):
            self.reply(HTTPStatus.NOT_FOUND)
            return False
        return True

    def do_OPTIONS(self):
        if not self.check_request():
            return
        requested_method = self.headers.get("Access-Control-Request-Method")
        requested_headers = {
            header.strip().lower()
            for header in self.headers.get("Access-Control-Request-Headers", "").split(",")
            if header.strip()
        }
        unsupported_headers = requested_headers - {"authorization", "content-type"}
        if requested_method != "POST" or unsupported_headers:
            self.log_error(
                "CORS preflight rejected: requested method=%r, unsupported headers=%r",
                requested_method, sorted(unsupported_headers),
            )
            self.reply(HTTPStatus.FORBIDDEN)
            return
        self.reply(HTTPStatus.NO_CONTENT)

    def read_request(self):
        if self.headers.get_content_type() != "application/json":
            self.reply(HTTPStatus.UNSUPPORTED_MEDIA_TYPE)
            return None

        lengths = self.headers.get_all("Content-Length", [])
        if self.headers.get("Transfer-Encoding") or len(lengths) != 1:
            self.reply(HTTPStatus.BAD_REQUEST)
            return None

        try:
            length = int(lengths[0])
            if not 0 < length <= MAX_REQUEST_BYTES:
                self.reply(HTTPStatus.REQUEST_ENTITY_TOO_LARGE)
                return None
            body = self.rfile.read(length)
            if len(body) != length:
                self.reply(HTTPStatus.BAD_REQUEST)
                return None
            data = json.loads(body)
        except (ValueError, RecursionError):
            self.reply(HTTPStatus.BAD_REQUEST)
            return None

        if not isinstance(data, dict):
            self.reply(HTTPStatus.BAD_REQUEST)
            return None
        return data

    def do_POST(self):
        if not self.check_request():
            return
        data = self.read_request()
        if data is None:
            return

        with self.server.lock:
            if self.path == SESSION_PATH:
                pin = data.get("pin")
                if not isinstance(pin, str) or not PIN_PATTERN.fullmatch(pin):
                    self.reply(HTTPStatus.BAD_REQUEST)
                    return
                self.reply(*self.server.session.authenticate(pin))
            else:
                self.handle_action(data.get("action"))

    def handle_action(self, action):
        if not self.server.session.allows(self.headers.get("Authorization", "")):
            self.reply(HTTPStatus.UNAUTHORIZED)
            return
        if action not in ("toggle-kiosk", "reboot", "poweroff"):
            self.reply(HTTPStatus.BAD_REQUEST)
            return
        if time.monotonic() < self.server.power_pending_until:
            self.reply(HTTPStatus.CONFLICT)
            return

        if action == "toggle-kiosk":
            self.server.session.clear()
            try:
                self.reply(HTTPStatus.ACCEPTED)
            finally:
                self.server.chromium.toggle()
            return

        try:
            schedule_power_action(action)
        except (OSError, subprocess.SubprocessError) as error:
            logging.error("Could not schedule %s: %s", action, getattr(error, "stderr", None) or error)
            self.reply(HTTPStatus.SERVICE_UNAVAILABLE)
            return

        self.server.power_pending_until = time.monotonic() + POWER_ACTION_DELAY_SECONDS
        self.server.session.clear()
        self.reply(HTTPStatus.ACCEPTED)


def interrupt(_signum, _frame):
    raise KeyboardInterrupt


def chromium_argument(value: str) -> str:
    switch, _, _ = value.partition("=")
    if not switch.startswith("--") or switch == "--":
        raise argparse.ArgumentTypeError("Use --chromium-arg=--flag or --chromium-arg=--flag=value.")
    if switch in ("--kiosk", "--user-data-dir", "--ozone-platform"):
        raise argparse.ArgumentTypeError(f"{switch} is set by the kiosk launcher.")
    return value


def main():
    parser = argparse.ArgumentParser(description="Run the No Chultwi kiosk and its local admin API.")
    parser.add_argument("--config", type=Path, default=Path.home() / ".config/no-chultwi/kiosk.json")
    parser.add_argument("--windowed", action="store_true", help="Start in a regular window for setup.")
    parser.add_argument(
        "--chromium-profile", type=Path, default=Path.home() / ".local/share/no-chultwi/chromium",
        help="Chromium user data directory shared by both modes.",
    )
    parser.add_argument(
        "--chromium-arg", type=chromium_argument, action="append", default=[], metavar="SWITCH",
        help="Extra Chromium switch for both modes. Pass as --chromium-arg=--flag=value; repeat as needed.",
    )
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    signal.signal(signal.SIGTERM, interrupt)

    try:
        config = Config.load(args.config)
        executable = shutil.which("chromium") or shutil.which("chromium-browser")
        if not executable:
            raise ValueError("Chromium is not installed.")

        chromium = Chromium(executable, config.url, args.chromium_profile.expanduser(), tuple(args.chromium_arg))
        try:
            with KioskAdminServer(config, chromium) as server:
                chromium.start(kiosk=not args.windowed)
                logging.info("Kiosk admin API listening on http://%s:%s", HOST, PORT)
                server.serve_forever()
        finally:
            chromium.stop()
    except KeyboardInterrupt:
        return 0
    except (OSError, ValueError) as error:
        logging.error("Kiosk startup failed: %s", error)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
