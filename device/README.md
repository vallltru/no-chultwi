# Raspberry Pi 키오스크

`kiosk_admin.py`는 Raspberry Pi OS의 데스크톱 세션에서 Chromium과 로컬 관리자 API를 실행합니다. 부팅 시 설정한 Vercel 주소를 `--kiosk`로 열고, **키오스크 전환**을 누르면 전용 Chromium을 종료한 뒤 같은 주소를 반대 모드로 엽니다. 두 모드에서 같은 Chromium 프로필을 사용합니다.

## Pi에 설치

1. 개발 PC에서 `device/kiosk_admin.py`를 Pi에 복사합니다. `kiosk@raspberrypi.local`은 실제 Pi 계정과 주소로 바꿉니다.

   ```sh
   scp device/kiosk_admin.py kiosk@raspberrypi.local:~/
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

3. `user`를 Vercel에 배포한 뒤 Pi 데스크톱의 터미널에서 아래 명령을 실행합니다. 새 Chromium 프로필에서 카메라 권한과 Vercel 주소의 루프백 접근 권한을 확인합니다. 루프백 접근 요청은 `user` 홈의 강의실 번호를 열 번 누르고 관리자 PIN을 제출할 때 발생합니다. 첫 설정이 끝나면 실행한 터미널에서 `Ctrl+C`로 종료합니다. [Chromium 로컬 네트워크 접근 문서](https://developer.chrome.com/docs/modern-web-guidance/guides/security/local-network-access)

   ```sh
   /usr/bin/python3 "$HOME/.local/lib/no-chultwi/kiosk_admin.py" --windowed
   ```

4. 기존 Chromium 자동 실행 줄을 아래 명령으로 교체합니다. `labwc`를 사용한다면 보통 `~/.config/labwc/autostart`에 있습니다. 부팅 후 키오스크 화면에서 관리자 메뉴로 일반 창과 키오스크를 오갈 수 있습니다. [Raspberry Pi 키오스크 가이드](https://www.raspberrypi.com/tutorials/how-to-use-a-raspberry-pi-in-kiosk-mode/)

   ```sh
   /usr/bin/python3 "$HOME/.local/lib/no-chultwi/kiosk_admin.py" >> "$HOME/.local/state/no-chultwi/kiosk.log" 2>&1 &
   ```

## 관리자 API

API는 `127.0.0.1:8765`에서 설정한 운영 주소의 요청을 받습니다. 인증으로 받은 토큰은 2분 동안 유효하며, 기기 명령 하나가 접수되면 만료됩니다.

| 요청 | 동작 |
| --- | --- |
| `POST /api/device-admin/session` | `{"pin":"…"}`을 검증하고 `{"token":"…"}`을 반환합니다. |
| `POST /api/device-admin/actions` | `Authorization: Bearer <token>`으로 인증하고 `{"action":"…"}`을 처리합니다. 지원 명령은 `toggle-kiosk`, `reboot`, `poweroff`입니다. |

재시작과 종료는 데스크톱 사용자 권한으로 `systemd-logind`에 예약합니다. 권한이 거부되면 `~/.local/state/no-chultwi/kiosk.log`에서 원인을 확인할 수 있습니다. 다른 사용자가 로그인한 상태 등에서는 시스템 정책에 따라 추가 권한이 필요할 수 있습니다. [systemd-logind 권한 문서](https://www.freedesktop.org/software/systemd/man/latest/org.freedesktop.login1.html#Security)
