# 노출튀 관리자

강의와 차시를 선택해 출결을 조회하고, 학생별 출결 상태를 사유와 함께 정정하는 앱입니다. 서버가 반환하는 전체 수강생 집계와 검색 결과 수를 함께 표시합니다.

## 로컬 실행

백엔드를 실행한 뒤 저장소의 `client` 디렉터리에서 아래 명령을 실행합니다.

```sh
pnpm install --frozen-lockfile
pnpm --filter admin dev
```

`http://localhost:5174`에서 관리자 계정으로 로그인합니다. 개발 서버는 `/api/v1/admin` 요청을 기본값 `http://localhost:8080`으로 전달합니다. 백엔드 주소가 다르면 `ADMIN_API_ORIGIN`을 설정해 개발 서버를 실행합니다.

```sh
ADMIN_API_ORIGIN=http://localhost:8081 pnpm --filter admin dev
```

## Vercel 배포

[Deploy Client 워크플로](/.github/workflows/deploy-client.yml)에서 `admin`을 선택합니다. 두 앱은 기본 API 주소 `http://43.203.41.116:8080`을 공유합니다. 주소를 바꿀 때는 GitHub Actions 저장소 변수 `KIOSK_API_ORIGIN`을 지정합니다. GitHub 저장소 시크릿 `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_ADMIN_PROJECT_ID`는 관리자 Vercel 프로젝트에 맞게 설정합니다.

기본 주소를 사용하면 Vercel에서 백엔드까지의 요청은 HTTP로 전송됩니다. 관리자 비밀번호와 토큰을 백엔드까지 암호화하려면 TLS가 설정된 API 주소를 `KIOSK_API_ORIGIN`에 지정합니다.

워크플로가 관리자 API 6개를 동일 출처로 프록시하고 응답 캐시를 끕니다. Vercel 외부에서 정적 앱을 빌드해 브라우저가 백엔드에 직접 연결하는 경우에는 빌드 시 `VITE_API_BASE_URL`에 백엔드 HTTPS 출처를 지정하고, 백엔드의 `CORS_ALLOWED_ORIGINS`에 정확한 관리자 웹 출처를 등록합니다. 출처 형식에는 스킴과 호스트, 기본값과 다른 포트가 포함됩니다.

## 운영 범위

- `ROLE_ADMIN` 계정에는 전체 강의의 조회·정정 권한이 있습니다. 담당 강의별 권한이 필요한 학교 운영에는 서버 권한 범위가 필요합니다.
- 세션은 메모리에 보관합니다. 새로고침, 로그아웃 또는 세션 만료 후에는 다시 로그인합니다.
- 서버는 정정 사유와 이전·변경 상태를 감사 로그에 저장합니다. 현재 API로 화면에 표시할 수 있는 정정 정보는 기록 방식과 최근 정정 시각입니다.
- 출결 집계는 현재 수강 명단과 등록된 차시를 기준으로 합니다. 학기의 공식 기록으로 사용하기 전에 차시 당시 명단의 보존, 차시 등록, 키오스크와 정정 요청이 겹칠 때의 처리 기준을 확정해야 합니다.
