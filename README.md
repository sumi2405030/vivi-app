# 비비 (Vivi) — 개인 비서 워크스페이스

Vite + React + TypeScript 프런트엔드와 Node.js + Express + PostgreSQL(Neon) 백엔드로 구성된 개인 비서 서비스입니다.

---

## HTTPS 요구사항 (카메라 · 마이크)

- 브라우저 보안 정책(Secure Context)상 **카메라(제스처·얼굴 존재 감지)와 마이크(Web Speech API 음성 입력)는 HTTPS 환경에서만 정상 동작**합니다.
- **Render**는 기본 도메인(`https://*.onrender.com`)에 **HTTPS를 자동으로 제공**하므로 별도 인증서 설정 없이 카메라·마이크 기능을 바로 사용하실 수 있습니다.
- 일반 HTTP 주소(예: 외부 IP의 `http://...`)에서는 카메라·마이크 권한 요청이 차단되므로, 프로덕션 환경에서는 반드시 HTTPS 주소로 접속해 주세요. (로컬 개발 환경의 `http://localhost`는 브라우저가 예외적으로 보안 컨텍스트로 허용합니다.)

---

## 배포 설정 (`render.yaml`) 및 배포 전 체크리스트

[`render.yaml`](./render.yaml)에 Render Web Service Blueprint 구성을 정의해 두었습니다.

- **빌드 명령**: `npm ci --include=dev && npm run build` (프런트엔드 `dist/` 및 백엔드 `dist-server/` 동시 빌드)
- **시작 명령**: `npm start` (`PORT` 환경 변수 바인딩, 프로덕션 모드에서 `dist/` 정적 파일 및 SPA 라우팅 제공)
- **헬스 체크 경로**: `/api/health`
- **필수 환경 변수 (`sync: false`, Render 대시보드에서 직접 입력)**:
  - `DATABASE_URL`: Neon PostgreSQL 연결 문자열
  - `JWT_SECRET`: 충분히 긴 무작위 서명 비밀키
  - `NODE_ENV`: `production` (`render.yaml`에 고정 정의, `Secure` 쿠키 활성화)
  - `PORT`: Render가 자동 주입

### 배포 전 체크리스트

- [ ] 저장소에 `.env` 파일 및 실제 비밀 값(`DATABASE_URL`, `JWT_SECRET`, 비밀번호, 토큰)이 포함되지 않았는지 확인
- [ ] 로컬에서 `npm run build` 후 `npm start` 실행 시 프런트엔드 화면과 `/api/health` 및 보호 API가 정상 동작하는지 확인
- [ ] Neon PostgreSQL 데이터베이스에 스키마(`npm run db:init`)가 생성되어 있는지 확인
- [ ] Render 대시보드 환경 변수에 `DATABASE_URL`, `JWT_SECRET` 값을 안전하게 입력
- [ ] 배포 후 HTTPS 주소(`https://...`)로 접속해 회원가입·로그인·CRUD·SSE·카메라/마이크 권한 동작 확인

---

## 로컬 실행 (선택)

로컬 PC에서 직접 실행해 보시려면 아래 순서대로 진행해 주세요.

1. **Neon 무료 프로젝트 생성**
   - [Neon](https://neon.tech)에 가입한 뒤 무료(Free) 플랜으로 새 프로젝트를 생성합니다.
   - 대시보드의 **Connection Details**에서 PostgreSQL 연결 문자열(`sslmode=require` 포함)을 복사합니다.
2. **환경 변수 파일(`.env`) 작성 및 `DATABASE_URL` 입력**
   - 프로젝트 루트의 [`.env.example`](./.env.example)을 복사해 `.env` 파일을 생성합니다. (`.env`는 `.gitignore`에 등록되어 있으며 저장소에 커밋하지 마세요.)
   - 복사한 Neon 연결 문자열을 `DATABASE_URL`에 입력하고, `JWT_SECRET`에는 임의의 긴 무작위 문자열을 설정합니다. (`PORT` 미입력 시 기본값 `3001` 사용)
3. **의존성 설치 및 DB 테이블 초기화**
   ```bash
   npm install
   npm run db:init
   ```
4. **실행**
   - 개발 모드(프런트 Vite + 백엔드 동시 실행):
     ```bash
     npm run dev
     ```
   - 프로덕션 빌드 및 단일 서버 실행(`dist/` 정적 파일 + API 동시 제공):
     ```bash
     npm run build
     npm start
     ```

---

## 온디바이스 비전 모델 출처 및 라이선스

본 프로젝트는 카메라 영상을 서버로 전송하거나 저장하지 않고, 브라우저 내부(`@mediapipe/tasks-vision`)에서만 손 제스처와 얼굴 존재 여부를 감지합니다.

| 파일 경로 | 출처 (공식 배포 주소) | 라이선스 |
| :--- | :--- | :--- |
| `public/models/hand_landmarker.task` | [Google MediaPipe HandLandmarker (float16)](https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task) | **Apache License 2.0** |
| `public/models/blaze_face_short_range.tflite` | [Google MediaPipe FaceDetector BlazeFace (float16)](https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/latest/blaze_face_short_range.tflite) | **Apache License 2.0** |
| `public/mediapipe/wasm/*` | `@mediapipe/tasks-vision` 패키지 번들 WASM 런타임 | **Apache License 2.0** |

### 개인정보 및 생체정보 처리 원칙
- 카메라 영상, 캡처 이미지, 손 제스처 좌표, 얼굴 감지 결과는 서버로 전송하거나 저장·로그에 남기지 않습니다.
- 얼굴 인식(신원 식별), 감정 분석, 나이·성별 추정, 손 모양을 이용한 사용자 식별을 수행하지 않습니다.
