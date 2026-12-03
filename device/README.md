# Raspberry Pi 키오스크

`kiosk_admin.py`는 Raspberry Pi OS의 데스크톱 세션에서 Chromium과 로컬 관리자 API를 실행합니다. 부팅 시 설정한 Vercel 주소를 `--kiosk`로 열고, **키오스크 전환**을 누르면 전용 Chromium을 종료한 뒤 같은 주소를 반대 모드로 엽니다. 두 모드에서 같은 Chromium 프로필을 사용합니다.

## Pi에 설치

1. 개발 PC에서 런처와 전원 제어용 Polkit 규칙을 Pi에 복사합니다. `attendance@face-attendance.local`은 설치할 Pi의 데스크톱 계정과 주소입니다.

   ```sh
   scp device/kiosk_admin.py device/50-no-chultwi-kiosk.rules attendance@face-attendance.local:~/
   ```

2. Pi에서 키오스크를 띄우는 데스크톱 사용자로 접속해 프로그램과 설정 파일을 준비합니다. Python 3.10 이상, Chromium, systemd가 필요합니다.

   ```sh
   mkdir -p ~/.local/lib/no-chultwi ~/.local/state/no-chultwi ~/.config/no-chultwi
   install -m 700 ~/kiosk_admin.py ~/.local/lib/no-chultwi/kiosk_admin.py
   (umask 077 && touch ~/.config/no-chultwi/kiosk.json)
   chmod 600 ~/.config/no-chultwi/kiosk.json
   nano ~/.config/no-chultwi/kiosk.json
   ```

   `url`은 Chromium에서 최종적으로 열리는 Vercel 운영 주소입니다. `pin`은 맨 앞의 `0`도 유지하도록 숫자 네 자리를 문자열로 입력합니다.

   ```json
   {
     "url": "https://your-user-project.vercel.app",
     "pin": "여기에 네 자리 숫자 입력"
   }
   ```

3. Pi에 Polkit 규칙을 설치합니다. 기본 규칙은 로컬 데스크톱에 로그인한 `attendance` 계정에 재시작과 종료 권한을 부여합니다. 설치 계정이 다르면 파일의 `attendance`를 해당 계정으로 바꿉니다. [Polkit 규칙 문서](https://polkit.pages.freedesktop.org/polkit/polkit.8.html#polkit-rules)

   ```sh
   sudo install -o root -g root -m 644 ~/50-no-chultwi-kiosk.rules /etc/polkit-1/rules.d/50-no-chultwi-kiosk.rules
   ```

4. `user`를 Vercel에 배포한 뒤 Pi 데스크톱의 터미널에서 아래 명령을 실행합니다. 런처는 데스크톱 세션의 `WAYLAND_DISPLAY` 또는 `DISPLAY`로 Chromium의 화면 서버를 선택합니다. 새 Chromium 프로필에서 카메라 권한과 Vercel 주소의 루프백 접근 권한을 확인합니다. 루프백 접근 요청은 `user` 홈의 강의실 번호를 열 번 누르고 관리자 PIN을 제출할 때 발생합니다. 첫 설정이 끝나면 실행한 터미널에서 `Ctrl+C`로 종료합니다. [Chromium 화면 서버 옵션](https://chromium.googlesource.com/chromium/src/+/HEAD/docs/ozone_overview.md#running-with-ozone) · [Chromium 로컬 네트워크 접근 문서](https://developer.chrome.com/docs/modern-web-guidance/guides/security/local-network-access)

   ```sh
   /usr/bin/python3 "$HOME/.local/lib/no-chultwi/kiosk_admin.py" --windowed
   ```

5. 기존 Chromium 자동 실행 줄을 아래 명령으로 교체합니다. `labwc`를 사용한다면 보통 `~/.config/labwc/autostart`에 있습니다. 부팅 후 키오스크 화면에서 관리자 메뉴로 일반 창과 키오스크를 오갈 수 있습니다. [Raspberry Pi 키오스크 가이드](https://www.raspberrypi.com/tutorials/how-to-use-a-raspberry-pi-in-kiosk-mode/)

   ```sh
   /usr/bin/python3 "$HOME/.local/lib/no-chultwi/kiosk_admin.py" >> "$HOME/.local/state/no-chultwi/kiosk.log" 2>&1 &
   ```

   기존 Chromium 사용자 데이터 디렉터리는 `--chromium-profile "$HOME/.config/attendance-kiosk"`처럼 지정합니다. 기존 스위치도 `--chromium-arg=--force-device-scale-factor=0.95` 형식으로 하나씩 전달할 수 있습니다. 지정한 디렉터리와 스위치는 일반 창과 키오스크 모드에 모두 적용됩니다. [Chromium 사용자 데이터 디렉터리 문서](https://chromium.googlesource.com/chromium/src/+/main/docs/user_data_dir.md)

## 관리자 API

API는 `127.0.0.1:8765`에서 설정한 운영 주소의 요청을 받습니다. 인증으로 받은 토큰은 2분 동안 유효하며, 기기 명령 하나가 접수되면 만료됩니다.

| 요청 | 동작 |
| --- | --- |
| `POST /api/device-admin/session` | `{"pin":"…"}`을 검증하고 `{"token":"…"}`을 반환합니다. |
| `POST /api/device-admin/actions` | `Authorization: Bearer <token>`으로 인증하고 `{"action":"…"}`을 처리합니다. 지원 명령은 `toggle-kiosk`, `reboot`, `poweroff`입니다. |

재시작과 종료는 데스크톱 사용자 권한으로 `systemd-logind`에 예약합니다. `Interactive authentication required`가 표시되면 위 Polkit 규칙이 설치되어 있는지 확인합니다. 실제 기기를 재시작하거나 끄기 전에 Pi 데스크톱 터미널에서 아래 명령을 실행해 두 권한이 모두 `s "yes"`인지 확인할 수 있습니다. [systemd-logind 권한 문서](https://www.freedesktop.org/software/systemd/man/latest/org.freedesktop.login1.html#Security)

```sh
busctl --system call org.freedesktop.login1 /org/freedesktop/login1 org.freedesktop.login1.Manager CanReboot
busctl --system call org.freedesktop.login1 /org/freedesktop/login1 org.freedesktop.login1.Manager CanPowerOff
```

`OPTIONS`가 `403`이면 실행 로그에 거부된 `Host`나 `Origin`, 또는 허용하지 않는 메서드와 헤더 이름이 표시됩니다. `Origin`이 다르면 Chromium이 최종적으로 표시하는 HTTPS 주소를 `kiosk.json`의 `url`에 저장하고 런처를 다시 실행합니다.
