# 백엔드 & AI 서비스

Spring Boot API는 키오스크 단말기와 관리자 웹 요청을 처리합니다.

- **키오스크 API:** 단말기 인증(`X-Device-Id`, `X-Device-Key`), 서울시립대 WISE 시간표 기반 현재 출석 차시 조회, AI 사이드카를 통한 512차원 얼굴 인식 및 60초 일회용 토큰 발급, 멱등성 출석 확정을 처리합니다.
- **관리자 API:** JWT 로그인(`ROLE_ADMIN`) 및 권한 분리, 강의·기간별 차시 조회, 차시별 출결 목록·자동 결석 집계 조회, 수동 정정 및 감사 이력을 제공합니다.

요청·응답 형식은 [출석 API 명세](ATTENDANCE_API_SPEC.md)를 참고하세요.

## 사용 버전

| 구성 | 저장소 설정 |
| --- | --- |
| Java | JDK 17 |
| Spring Boot | 4.1.1 |
| Gradle | Wrapper 9.7.1 |
| Python (AI 사이드카) | Python 3.12 (`FastAPI`, `InsightFace >=2.1`, `ONNX Runtime`) |
| 데이터베이스 | 로컬 H2 인메모리, 운영 AWS RDS MySQL 8.4 (로컬 MySQL 테스트: [docker-compose.local.yml](../docker-compose.local.yml)) |

빌드 기준은 [Gradle 설정](backend/build.gradle)과 [Wrapper 설정](backend/gradle/wrapper/gradle-wrapper.properties)에서 확인할 수 있습니다. Gradle Wrapper를 사용하면 첫 실행에 지정된 Gradle 배포판을 내려받습니다.

## 로컬 실행과 테스트

저장소 루트에서 시작합니다.

**Windows PowerShell**

```powershell
Set-Location api/backend
.\gradlew.bat bootRun
```

**Linux / macOS**

```bash
cd api/backend
bash ./gradlew bootRun
```

기본 프로필은 `local`이며 API는 `http://localhost:8080`에서 실행됩니다. 로컬 H2 데이터는 서버를 종료하면 사라집니다.

| 작업 | Windows PowerShell | Linux / macOS |
| --- | --- | --- |
| 백엔드 테스트 | `.\gradlew.bat test` | `bash ./gradlew test` |
| 테스트 포함 빌드 | `.\gradlew.bat build` | `bash ./gradlew build` |
| AI 서비스 테스트 | `pytest -v` (`api/ai` 내 실행) | `pytest -v` (`api/ai` 내 실행) |

테스트와 빌드 명령은 서버를 종료하거나 별도 터미널에서 `api/backend`로 이동해 실행합니다.

## 연동 설정

로컬에서 `bootRun`을 실행할 때는 실행 전에 셸 환경 변수를 설정합니다. 루트의 [`.env.example`](../.env.example)은 Docker Compose 운영 배포용 템플릿입니다.

| 변수 | 역할 |
| --- | --- |
| `DB_HOST` | 운영 AWS RDS 엔드포인트 (로컬 MySQL 오버라이드 시 `db`). |
| `DB_PORT` | DB 포트. 기본값은 `3306`입니다. |
| `DB_SSL_MODE` | JDBC SSL 모드. 운영 RDS 기본값은 `REQUIRED`, 로컬 Docker MySQL 테스트 시 `PREFERRED`를 권장합니다. |
| `MYSQL_DATABASE` | 데이터베이스 이름. 기본값은 `nochultwidb`입니다. |
| `MYSQL_USER` | DB 사용자 이름. 기본값은 `nochultwi_user`입니다. |
| `MYSQL_PASSWORD` | DB 비밀번호 (운영 필수). |
| `CORS_ALLOWED_ORIGINS` | 허용할 브라우저 출처 목록 (쉼표 구분, 와일드카드 `*` 불가). |
| `SCHOOL_UOS_API_KEY` | WISE 시간표 조회용 API 키. 로컬에서는 [설정 예제](backend/src/main/resources/application-secret.properties.example)를 같은 디렉터리의 `application-secret.properties`로 복사해 키를 지정할 수도 있습니다. |
| `AI_FACE_ENABLED` | 운영 Compose 기본값 `true`는 실제 AI 추론 서비스에 연결하고, 로컬 `bootRun`/`false`는 모의 인식 어댑터를 사용합니다. |
| `AI_FACE_SERVER_URL` | 백엔드에서 접근할 수 있는 추론 서비스 주소. 운영 Compose 기본값은 `http://ai:8000`, 로컬 개별 실행 시 기본값은 `http://localhost:8000`입니다. |
| `AI_SIMILARITY_THRESHOLD` | 얼굴 벡터 매칭 임계값. 기본값은 `0.42`입니다. |
| `AI_MODEL_PACK` | InsightFace 모델 팩 이름 (기본 `buffalo_l`, 중앙 최근접 1인 인식 최적화 적용). |
| `AI_DET_SIZE` | InsightFace 검출 입력 해상도 (기본 `640`, 범위 `160~1280`). |
| `AI_MAX_CONCURRENT_INFERENCES` | AI 사이드카 동시 추론 요청 상한 (기본 `1`). |
| `AI_INTERNAL_SECRET` | 추론 서비스에 내부 인증을 설정한 경우 백엔드·AI 양쪽에 같은 값으로 지정합니다. |
| `JWT_SECRET` | 관리자 JWT(HS256) 서명 키. 운영 환경에서는 32바이트 이상의 무작위 시크릿이 필수입니다. |
| `JWT_EXPIRATION_SECONDS` | 관리자 액세스 토큰 만료 시간(초). 기본값은 `7200`입니다. |

WISE의 조회 학년도와 학기 코드는 [공통 설정](backend/src/main/resources/application.properties)에 있습니다. 학기가 바뀌면 `school.uos.year`와 `school.uos.term`을 확인하세요. 실제 추론 서비스를 실행하거나 로컬에서 테스트하려면 [AI 서비스 README](ai/README.md)를 참고하세요.

## CI와 EC2 배포

- **CI ([ci.yml](../.github/workflows/ci.yml)):** `dev`, `main` 대상 PR 중 `api/**` 코드가 변경(`!api/**/*.md`)되거나 워크플로우 자체가 수정될 때 백엔드 Gradle 테스트와 AI 서비스 `pytest`를 실행합니다.
- **CD ([deploy.yml](../.github/workflows/deploy.yml)):** `dev`에 백엔드·AI·배포 설정 변경이 푸시되거나 `workflow_dispatch`로 수동 실행될 때 Spring Boot JAR과 `nochultwi-backend`, `nochultwi-ai` Docker 이미지를 Docker Hub에 게시하고 EC2에서 `docker compose`로 반영합니다.
- **운영 설정 ([docker-compose.yml](../docker-compose.yml)):** `prod` 프로필, 외부 AWS RDS(MySQL 8.4, `sslMode=REQUIRED`), 그리고 Docker 내부 네트워크 전용 AI 추론 사이드카(`http://ai:8000`, `AI_FACE_ENABLED=true`, 외부 포트 미노출)로 구성됩니다. 로컬에서 Docker MySQL 8.4와 함께 검증할 때는 [docker-compose.local.yml](../docker-compose.local.yml)을 오버라이드로 사용합니다.
- **배포 확인 범위:** AI 사이드카 `/health`(`status == "UP"`, `model_loaded == true`) 헬스체크 통과 후 백엔드 컨테이너가 기동하며, 배포 스크립트가 최대 60초 동안 `GET /api/v1/admin/auth/me` HTTP 응답(`401`/`200`)으로 기동과 RDS 연결을 검증합니다.
