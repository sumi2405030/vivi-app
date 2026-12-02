# REST · SSE API 계약 명세서 (`docs/03_contract.md`)

> **참조 문서**: [`docs/01_requirements.md`](./01_requirements.md), [`docs/02_design.md`](./02_design.md), [`.antigravityrules`](../.antigravityrules)
>
> **계약 원칙 (구현 전 확인 필수)**:
> 1. 본 문서에 정의되지 않은 API 경로, 메서드, 요청/응답 필드는 임의로 추가하지 않습니다.
> 2. **보안·비노출 원칙**: 비밀번호 원문, 비밀번호 해시, JWT 비밀키, DB 접속 주소, 외부 API 키는 어떠한 API 응답·오류 메시지·SSE 이벤트·서버/클라이언트 로그에도 출력하지 않으며, 서버 설정 값은 환경 변수(`DATABASE_URL`, `JWT_SECRET` 등)로만 읽습니다.
> 3. **개인정보 및 카메라 비전송 원칙**: 이메일 예시는 `@example.com`만 사용합니다. 카메라 영상·캡처, 손 제스처 좌표, 얼굴 감지 결과는 어떠한 REST·SSE 엔드포인트로도 전송·저장·로깅하지 않습니다.
> 4. **사용자 격리 원칙**: 인증이 필요한 모든 데이터 조회·변경·실행·SSE 구독은 서버에서 `httpOnly` JWT 쿠키로 검증한 현재 로그인 사용자의 `user_id` 조건을 반드시 적용합니다.

---

## 1. 공통 규약

### 1.1 인증 및 전송 방식
- **Content-Type**: REST 요청/응답은 `application/json; charset=utf-8` (SSE는 `text/event-stream; charset=utf-8`)
- **인증 쿠키**: 로그인 성공 시 서버가 `httpOnly`, `SameSite=Lax` (운영 HTTPS 환경에서 `Secure`) 속성의 JWT 쿠키를 발급합니다. 클라이언트는 쿠키 값을 직접 읽거나 본문에 포함하지 않으며, `credentials: "include"`로 요청합니다.

### 1.2 공통 오류 응답 형식
모든 `4xx` / `5xx` 실패 응답은 아래 형식을 따릅니다.

```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "사용자에게 보일 한국어 존댓말 안내 문구입니다."
  }
}
```

### 1.3 공통 HTTP 상태 코드 및 대표 `error.code`

| 상태 코드 | 의미 | 대표 `error.code` | 사용 상황 |
| :---: | :--- | :--- | :--- |
| `400` | 잘못된 요청 | `INVALID_INPUT`, `INVALID_QUERY`, `APPROVAL_REQUIRED` | 필수 필드 누락, 형식 오류, 쿼리 누락, 미승인 실행 시도 |
| `401` | 인증 실패 / 만료 | `UNAUTHORIZED`, `SESSION_EXPIRED`, `INVALID_CREDENTIALS` | 로그인 쿠키 없음, JWT 만료/변조, 이메일·비밀번호 불일치 |
| `403` | 권한 없음 / 금지됨 | `FORBIDDEN_ACTION`, `UNSUPPORTED_COMMAND` | 정책상 허용되지 않는 요청, Won't 범위 명령 요청 |
| `404` | 자원 없음 (또는 타인 자원) | `NOT_FOUND` | 존재하지 않는 ID이거나 다른 사용자의 `user_id`에 속한 자원(존재 여부 비노출) |
| `409` | 상태·데이터 충돌 | `EMAIL_ALREADY_EXISTS`, `INVALID_PLAN_STATE` | 중복 이메일 회원가입, 이미 처리·취소·만료된 Plan 재실행 |
| `503` | 외부 API 장애 | `WEATHER_UNAVAILABLE` | Open-Meteo 호출 실패, 응답 지연(타임아웃), 파싱 불가 |

### 1.4 공통 `Plan` 객체 스키마
`docs/02_design.md`의 명령 상태 기계(`대기`, `질문 대기`, `승인 대기`, `실행 중`, `완료`, `실패`)와 매핑됩니다.

```json
{
  "id": "plan_01J...",
  "intent": "create_event",
  "slots": {
    "title": "팀 주간 회의",
    "start_at": "2026-12-03T10:00:00+09:00",
    "end_at": "2026-12-03T11:00:00+09:00"
  },
  "steps": [
    {
      "order": 1,
      "action": "events.create",
      "description": "2026-12-03 10:00에 '팀 주간 회의' 일정을 등록합니다."
    }
  ],
  "requires_approval": true,
  "risk_level": "medium",
  "status": "awaiting_approval"
}
```

- `risk_level`: `"low"` | `"medium"` | `"high"` *(세부 분류 기준은 질문 목록 참조)*
- `status`: `"clarifying"` | `"awaiting_approval"` | `"executing"` | `"completed"` | `"failed"` | `"rejected"` | `"cancelled"`

---

## 2. 인증 API (`/api/auth/*`)

> **로그·응답 보안**: `password`, `password_hash`, `JWT_SECRET`은 응답 본문 및 서버/클라이언트 로그에 절대 포함하지 않습니다.

### 2.1 회원가입 — `POST /api/auth/signup`
- **인증 필요**: 아니오 (`비로그인` → `가입 중` → `로그인됨` 또는 `비로그인`, *질문 목록 #1 참조*)
- **요청 본문**:
```json
{
  "email": "user@example.com",
  "password": "<비밀번호 입력값>"
}
```
- **성공 응답 (`201 Created`)**: `httpOnly` JWT 쿠키 설정 *(정책 확정 후 적용)*
```json
{
  "user": {
    "id": 1,
    "email": "user@example.com",
    "created_at": "2026-12-02T10:40:00+09:00"
  }
}
```
- **실패 응답**:
  - `400` (`INVALID_INPUT`): 이메일 형식 오류 또는 비밀번호 규칙 미충족 (`"이메일 형식과 비밀번호를 다시 확인해 주세요."`)
  - `409` (`EMAIL_ALREADY_EXISTS`): 이미 가입된 이메일 (`"이미 등록된 이메일입니다. 로그인해 주세요."`)

### 2.2 로그인 — `POST /api/auth/login`
- **인증 필요**: 아니오 (`비로그인` 또는 `세션 만료` → `로그인됨`)
- **요청 본문**:
```json
{
  "email": "user@example.com",
  "password": "<비밀번호 입력값>"
}
```
- **성공 응답 (`200 OK`)**: `Set-Cookie`로 `httpOnly` JWT 쿠키 발급
```json
{
  "user": {
    "id": 1,
    "email": "user@example.com",
    "created_at": "2026-12-02T10:40:00+09:00"
  }
}
```
- **실패 응답**:
  - `400` (`INVALID_INPUT`): 이메일 또는 비밀번호 누락 (`"이메일과 비밀번호를 모두 입력해 주세요."`)
  - `401` (`INVALID_CREDENTIALS`): 이메일 미존재 또는 `bcrypt` 검증 실패 (`"이메일 또는 비밀번호가 올바르지 않습니다."`)

### 2.3 로그아웃 — `POST /api/auth/logout`
- **인증 필요**: 예 (`로그인됨` 또는 `세션 만료` → `비로그인`)
- **요청 본문**: 없음
- **성공 응답 (`200 OK`)**: `httpOnly` JWT 쿠키 만료 삭제
```json
{
  "ok": true,
  "message": "안전하게 로그아웃되었습니다."
}
```
- **실패 응답**:
  - `401` (`UNAUTHORIZED` / `SESSION_EXPIRED`): 비로그인 상태에서 호출 시 (`"로그인이 필요합니다. 먼저 로그인해 주세요."`)

### 2.4 현재 사용자 조회 — `GET /api/auth/me`
- **인증 필요**: 예
- **요청 파라미터**: 없음 (`httpOnly` JWT 쿠키로 식별)
- **성공 응답 (`200 OK`)**:
```json
{
  "user": {
    "id": 1,
    "email": "user@example.com",
    "created_at": "2026-12-02T10:40:00+09:00"
  }
}
```
- **실패 응답**:
  - `401` (`UNAUTHORIZED` / `SESSION_EXPIRED`): 쿠키 누락·만료·무효 (`"인증이 만료되었습니다. 다시 로그인해 주세요."`)

---

## 3. 사용자 데이터 API (로그인 필수, 본인 `user_id`만 접근)

모든 엔드포인트 공통 규칙:
- 미인증 또는 만료된 쿠키 → `401` (`UNAUTHORIZED` / `SESSION_EXPIRED`)
- 타인의 `user_id`에 속한 자원 접근 또는 존재하지 않는 `:id` 요청 → `404` (`NOT_FOUND`, `"요청하신 항목을 찾을 수 없습니다."`)
- 데이터 생성·수정·삭제 성공 시 서버는 동일 `user_id`의 SSE 연결에만 `data.changed` 이벤트를 전송합니다.

### 3.1 할 일 — `/api/tasks` (`GET` · `POST` · `PATCH` · `DELETE`)

| 메서드 | 경로 | 요청 | 성공 응답 | 실패 응답 (`상태 코드`, `error.code`) |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/tasks` | 쿼리 선택: `?completed=true\|false` | `200`: `{ "items": [ { "id", "title", "completed", "due_date", "created_at", "updated_at" } ] }` | `401` `UNAUTHORIZED`<br>`400` `INVALID_QUERY` (잘못된 필터 값) |
| `POST` | `/api/tasks` | `{ "title": "보고서 초안 작성", "due_date": "2026-12-03" }` | `201`: `{ "item": { "id", "title", "completed": false, "due_date", "created_at", "updated_at" } }` | `401` `UNAUTHORIZED`<br>`400` `INVALID_INPUT` (제목 누락·길이 초과) |
| `PATCH` | `/api/tasks/:id` | `{ "title"?: "...", "completed"?: true, "due_date"?: "..." }` | `200`: `{ "item": { ... } }` | `401` `UNAUTHORIZED`<br>`400` `INVALID_INPUT` (변경 필드 없음)<br>`404` `NOT_FOUND` (미존재 또는 타인 자원) |
| `DELETE` | `/api/tasks/:id` | 경로 `:id` | `200`: `{ "ok": true, "deleted_id": 10 }` | `401` `UNAUTHORIZED`<br>`404` `NOT_FOUND` (미존재 또는 타인 자원) |

### 3.2 메모 — `/api/memos` (`GET` · `POST` · `PATCH` · `DELETE`)

| 메서드 | 경로 | 요청 | 성공 응답 | 실패 응답 (`상태 코드`, `error.code`) |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/memos` | 없음 | `200`: `{ "items": [ { "id", "title", "content", "created_at", "updated_at" } ] }` | `401` `UNAUTHORIZED` |
| `POST` | `/api/memos` | `{ "title"?: "회의 메모", "content": "핵심 안건 정리" }` | `201`: `{ "item": { "id", "title", "content", "created_at", "updated_at" } }` | `401` `UNAUTHORIZED`<br>`400` `INVALID_INPUT` (`content` 공백 또는 최대 길이 초과) |
| `PATCH` | `/api/memos/:id` | `{ "title"?: "...", "content"?: "..." }` | `200`: `{ "item": { ... } }` | `401` `UNAUTHORIZED`<br>`400` `INVALID_INPUT`<br>`404` `NOT_FOUND` |
| `DELETE` | `/api/memos/:id` | 경로 `:id` | `200`: `{ "ok": true, "deleted_id": 5 }` | `401` `UNAUTHORIZED`<br>`404` `NOT_FOUND` |

### 3.3 일정 — `/api/events` (`GET` · `POST` · `PATCH` · `DELETE`)

| 메서드 | 경로 | 요청 | 성공 응답 | 실패 응답 (`상태 코드`, `error.code`) |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/events` | 쿼리 선택: `?from=ISO8601&to=ISO8601` | `200`: `{ "items": [ { "id", "title", "start_at", "end_at", "description", "created_at", "updated_at" } ] }` | `401` `UNAUTHORIZED`<br>`400` `INVALID_QUERY` (날짜 형식/범위 오류) |
| `POST` | `/api/events` | `{ "title": "팀 회의", "start_at": "2026-12-03T10:00:00+09:00", "end_at": "2026-12-03T11:00:00+09:00", "description"?: "..." }` | `201`: `{ "item": { ... } }` | `401` `UNAUTHORIZED`<br>`400` `INVALID_INPUT` (제목·시간 누락 또는 종료<시작) |
| `PATCH` | `/api/events/:id` | `{ "title"?: "...", "start_at"?: "...", "end_at"?: "...", "description"?: "..." }` | `200`: `{ "item": { ... } }` | `401` `UNAUTHORIZED`<br>`400` `INVALID_INPUT`<br>`404` `NOT_FOUND` |
| `DELETE` | `/api/events/:id` | 경로 `:id` | `200`: `{ "ok": true, "deleted_id": 3 }` | `401` `UNAUTHORIZED`<br>`404` `NOT_FOUND` |

### 3.4 실행 로그 — `/api/logs` (`GET` · `POST` · `PATCH` · `DELETE`)

> 참고: 실행 로그는 기본적으로 `POST /api/assistant/execute` 실행 시 서버가 자동 기록합니다. `POST·PATCH·DELETE` 직접 호출 허용 범위는 [질문 목록 #2](#7-질문-목록-확정-필요-항목)에서 확정이 필요합니다.

| 메서드 | 경로 | 요청 | 성공 응답 | 실패 응답 (`상태 코드`, `error.code`) |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/logs` | 쿼리 선택: `?from=ISO8601&to=ISO8601` | `200`: `{ "items": [ { "id", "plan_id", "intent", "status", "summary", "created_at" } ] }` | `401` `UNAUTHORIZED`<br>`400` `INVALID_QUERY` |
| `POST` | `/api/logs` | `{ "plan_id"?: "...", "intent": "...", "status": "completed\|failed\|rejected", "summary": "..." }` | `201`: `{ "item": { ... } }` | `401` `UNAUTHORIZED`<br>`400` `INVALID_INPUT`<br>`403` `FORBIDDEN_ACTION` *(서버 전용 정책 시)* |
| `PATCH` | `/api/logs/:id` | `{ "summary"?: "..." }` | `200`: `{ "item": { ... } }` | `401` `UNAUTHORIZED`<br>`400` `INVALID_INPUT`<br>`403` `FORBIDDEN_ACTION`<br>`404` `NOT_FOUND` |
| `DELETE` | `/api/logs/:id` | 경로 `:id` | `200`: `{ "ok": true, "deleted_id": 12 }` | `401` `UNAUTHORIZED`<br>`403` `FORBIDDEN_ACTION`<br>`404` `NOT_FOUND` |

### 3.5 결정 일지 — `/api/decisions` (`GET` · `POST` · `PATCH` · `DELETE`)

| 메서드 | 경로 | 요청 | 성공 응답 | 실패 응답 (`상태 코드`, `error.code`) |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/decisions` | 쿼리 선택: `?from=ISO8601&to=ISO8601` | `200`: `{ "items": [ { "id", "plan_id", "title", "outcome", "reason", "created_at", "updated_at" } ] }` | `401` `UNAUTHORIZED`<br>`400` `INVALID_QUERY` |
| `POST` | `/api/decisions` | `{ "plan_id"?: "...", "title": "...", "outcome": "approved\|rejected\|cancelled", "reason"?: "..." }` | `201`: `{ "item": { ... } }` | `401` `UNAUTHORIZED`<br>`400` `INVALID_INPUT` |
| `PATCH` | `/api/decisions/:id` | `{ "title"?: "...", "outcome"?: "...", "reason"?: "..." }` | `200`: `{ "item": { ... } }` | `401` `UNAUTHORIZED`<br>`400` `INVALID_INPUT`<br>`404` `NOT_FOUND` |
| `DELETE` | `/api/decisions/:id` | 경로 `:id` | `200`: `{ "ok": true, "deleted_id": 7 }` | `401` `UNAUTHORIZED`<br>`404` `NOT_FOUND` |

---

## 4. 명령 · KPT 초안 · 날씨 API

### 4.1 명령 해석 — `POST /api/assistant/interpret`
- **인증 필요**: 예 (`로그인됨`)
- **역할**: 텍스트(키보드 입력 또는 브라우저 Web Speech API 인식 결과)를 `Plan`으로 변환합니다. (승인 없는 데이터 변경 실행 없음)
- **요청 본문**:
```json
{
  "text": "내일 오전 10시에 팀 회의 일정 잡아 주세요",
  "context_plan_id": null
}
```
- **성공 응답 (`200 OK`)**:
  - **모호한 명령 (`질문 대기`)**:
    ```json
    {
      "plan": {
        "id": "plan_01J...",
        "intent": "clarify",
        "slots": {},
        "steps": [],
        "requires_approval": false,
        "risk_level": "low",
        "status": "clarifying"
      },
      "reply_text": "어느 날짜와 시간으로 일정을 등록할까요?",
      "question": "날짜와 시작 시간을 알려 주세요."
    }
    ```
  - **변경 명령 (`승인 대기`)**: `requires_approval: true`, `status: "awaiting_approval"` 반환 + 동일 `user_id` SSE로 `plan.created` 발행
  - **단순 조회 (`바로 실행`, `실행 중` 미경유)**: `requires_approval: false`, `status: "completed"` + 조회 결과 `result` 및 `reply_text` 반환
- **실패 응답**:
  - `400` (`INVALID_INPUT`): 빈 텍스트 (`"명령 내용을 입력해 주세요."`)
  - `401` (`UNAUTHORIZED` / `SESSION_EXPIRED`): 비로그인·만료
  - `403` (`UNSUPPORTED_COMMAND`): Won't 범위 기능 요청 (`"요청하신 기능은 현재 지원하지 않습니다."`)
  - `404` (`NOT_FOUND`): `context_plan_id`가 없거나 타인의 Plan인 경우

### 4.2 승인된 Plan 실행 — `POST /api/assistant/execute`
- **인증 필요**: 예 (`로그인됨`)
- **역할**: `status === "awaiting_approval"`인 Plan을 명시적 승인을 확인한 뒤 실행하고 실행 로그·결정 일지를 기록합니다.
- **요청 본문**:
```json
{
  "plan_id": "plan_01J...",
  "approved": true
}
```
*(승인 없이 실행 불가: `approved !== true`이면 절대 실행하지 않고 `400` `APPROVAL_REQUIRED` 반환)*
- **성공 응답 (`200 OK`)**: 실행 완료 후 SSE로 `plan.updated` 및 변경된 리소스에 대한 `data.changed` 발행 (본인 `user_id`에만)
```json
{
  "plan": {
    "id": "plan_01J...",
    "intent": "create_event",
    "slots": {
      "title": "팀 주간 회의",
      "start_at": "2026-12-03T10:00:00+09:00",
      "end_at": "2026-12-03T11:00:00+09:00"
    },
    "steps": [
      {
        "order": 1,
        "action": "events.create",
        "description": "2026-12-03 10:00에 '팀 주간 회의' 일정을 등록합니다."
      }
    ],
    "requires_approval": true,
    "risk_level": "medium",
    "status": "completed"
  },
  "result": {
    "resource": "events",
    "item_id": 3
  },
  "reply_text": "요청하신 일정 등록이 완료되었습니다."
}
```
- **실패 응답**:
  - `400` (`INVALID_INPUT` / `APPROVAL_REQUIRED`): `plan_id` 누락 또는 `approved !== true` (`"승인이 확인된 계획만 실행할 수 있습니다."`)
  - `401` (`UNAUTHORIZED` / `SESSION_EXPIRED`): 비로그인·만료
  - `404` (`NOT_FOUND`): `plan_id` 미존재 또는 타인 `user_id` 소유
  - `409` (`INVALID_PLAN_STATE`): 이미 `completed`, `cancelled`, `rejected`, `failed` 상태인 Plan 재실행 시 (`"이미 처리되었거나 만료된 계획입니다."`)
  - `503` (`WEATHER_UNAVAILABLE`): 실행 단계에 외부 날씨 연동 실패가 포함된 경우

### 4.3 날씨 조회 — `GET /api/weather?city=`
- **인증 필요**: 예 (`로그인됨`, *비로그인 허용 여부는 질문 목록 #3 참조*)
- **외부 API**: Open-Meteo만 사용 (API 키 불필요, 타임아웃 **5초**, 동일 도시 **10분 캐시**)
  1. **좌표 조회 (Geocoding)**: `GET https://geocoding-api.open-meteo.com/v1/search?name={city}&count=1&language=ko`
     - 실제 확인 응답(성공): `{ "results": [{ "id", "name": "서울특별시", "latitude": 37.566, "longitude": 126.9784, "country_code": "KR", "timezone": "Asia/Seoul" }], "generationtime_ms": 0.10 }`
     - 실제 확인 응답(없는 도시 또는 미매칭): `{ "generationtime_ms": 0.20 }` (`results` 필드 없음 → `503 WEATHER_UNAVAILABLE` 처리. 단, `"서울"` 등 주요 한글 도시명은 서버에서 `"Seoul"` 등 표준 검색어로 정규화 후 호출)
  2. **현재 날씨 조회 (Forecast)**: `GET https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}&current=temperature_2m,weather_code`
     - 실제 확인 응답: `{ "latitude": 37.55, "longitude": 127.0, "timezone": "GMT", "current_units": { "temperature_2m": "°C", "weather_code": "wmo code" }, "current": { "time": "2026-12-02T05:15", "interval": 900, "temperature_2m": 9.9, "weather_code": 1 } }`
- **요청**: Query `city` (예: `GET /api/weather?city=Seoul` 또는 `GET /api/weather?city=서울`)
- **성공 응답 (`200 OK`)**:
```json
{
  "city": "서울특별시",
  "query_city": "Seoul",
  "temperature_c": 9.9,
  "weather_code": 1,
  "condition_text": "대체로 맑음",
  "observed_at": "2026-12-02T05:15:00Z",
  "cached": false
}
```
- **실패 응답**:
  - `400` (`INVALID_QUERY`): `city` 파라미터 누락·공백 (`"조회할 도시 이름을 입력해 주세요."`)
  - `401` (`UNAUTHORIZED` / `SESSION_EXPIRED`): 비로그인·만료
  - `503` (`WEATHER_UNAVAILABLE`): Open-Meteo API 오류, 5초 타임아웃, 또는 없는 도시 (`"날씨 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요."`)

### 4.4 주간 KPT 초안 조회 — `GET /api/decisions/kpt-draft`
- **인증 필요**: 예 (`로그인됨`, 본인 `user_id`의 최근 7일 결정 일지·실행 로그만 규칙 기반 집계, 외부 AI 미사용)
- **요청 파라미터**: 없음 (서버 기준 최근 7일 자동 산정)
- **성공 응답 (`200 OK`)**:
```json
{
  "period": {
    "from": "2026-11-25",
    "to": "2026-12-02"
  },
  "source_count": 5,
  "keep": ["승인 완료된 일정 등록 3건이 지연 없이 실행되었습니다."],
  "problem": ["시간 정보 누락으로 확인 질문이 1건 발생했습니다."],
  "try": ["명령 시 날짜와 시작 시간을 함께 입력해 보세요."],
  "message": "최근 7일 기록을 바탕으로 주간 KPT 초안을 정리했습니다."
}
```
*(기록 0건일 때는 `source_count: 0`, 빈 배열과 함께 `"최근 7일간 기록된 결정 일지가 없습니다. 명령 실행 후 다시 확인해 주세요."` 반환)*
- **실패 응답**:
  - `401` (`UNAUTHORIZED` / `SESSION_EXPIRED`): 비로그인·만료 (`"인증이 만료되었습니다. 다시 로그인해 주세요."`)

---

## 5. 실시간 SSE 명세 (`GET /api/stream`)

- **메서드 · 경로**: `GET /api/stream`
- **인증 필요**: 예 (`httpOnly` JWT 쿠키 필수)
- **요청 헤더**: `Accept: text/event-stream`
- **성공 응답 (`200 OK`, `Content-Type: text/event-stream; charset=utf-8`)**:
  - **격리 보장**: 서버는 JWT에서 검증한 `user_id`별로 연결 채널을 격리 관리합니다. **어떠한 경우에도 다른 `user_id` 사용자의 이벤트(`plan.created`, `plan.updated`, `data.changed`)를 전송하지 않습니다.**
  - **이벤트 종류**:
    1. `plan.created`:
       ```text
       event: plan.created
       data: {"plan":{"id":"plan_01J...","intent":"create_event","slots":{},"steps":[],"requires_approval":true,"risk_level":"medium","status":"awaiting_approval"}}
       ```
    2. `plan.updated`:
       ```text
       event: plan.updated
       data: {"plan":{"id":"plan_01J...","intent":"create_event","slots":{},"steps":[],"requires_approval":true,"risk_level":"medium","status":"completed"}}
       ```
    3. `data.changed`:
       ```text
       event: data.changed
       data: {"resource":"events","action":"created","item_id":3,"updated_at":"2026-12-02T10:42:00+09:00"}
       ```
       (`resource`: `"tasks"` | `"memos"` | `"events"` | `"logs"` | `"decisions"`, `action`: `"created"` | `"updated"` | `"deleted"`)
- **실패 응답**:
  - `401` (`UNAUTHORIZED` / `SESSION_EXPIRED`): 유효한 로그인 쿠키 없이 연결 시도 시 JSON 오류 응답 반환 후 연결 거절

---

## 6. 완료 기준 자가 검증 표

| 완료 기준 | 충족 여부 | 근거 |
| :--- | :---: | :--- |
| 모든 API에 실패 응답(상태 코드 + `error.code`) 1개 이상 명시 | 충족 | 인증 4종, 데이터 5종(`GET·POST·PATCH·DELETE`), 명령 2종, 날씨, KPT 초안, SSE 모두 1개 이상의 실패 응답 명시 |
| 비밀번호 · 키가 응답 · 로그에 나오지 않는다고 명시 | 충족 | 상단 계약 원칙 2 및 인증 API 절에 비밀번호 원문·해시·JWT 비밀키·DB 주소·API 키 비노출 및 환경 변수 전용 로딩 명시 |
| SSE는 다른 사용자 이벤트를 보내지 않는다고 명시 | 충족 | 제5절 `GET /api/stream` 격리 보장에 `user_id`별 채널 격리 및 타 사용자 이벤트 절대 미전송 명시 |
| 공통 오류 및 `Plan` 스키마·상태 코드 준수 | 충족 | `error: { code, message }`, `Plan: { id, intent, slots, steps[], requires_approval, risk_level, status }`, `400·401·403·404·409·503` 반영 |

---

## 7. 질문 목록 (확정 필요 항목)

필드 및 동작을 임의로 가정하지 않기 위해, 코드 작성 전 아래 항목의 확정을 요청드립니다.

1. **회원가입(`POST /api/auth/signup`) 요청 필드 및 자동 로그인 여부**: 요청 본문에 `email`, `password` 외에 `name`(닉네임) 필드가 필요한지, 그리고 회원가입 성공 시 즉시 `httpOnly` JWT 쿠키를 발급(`201`)할지 아니면 쿠키 없이 로그인 화면으로 이동시킬지 확인이 필요합니다.
2. **`/api/logs` 및 `/api/decisions`의 `POST·PATCH·DELETE` 허용 정책**: 실행 로그(`/api/logs`)는 감사 추적용이므로 `GET`만 허용하고 클라이언트 직접 `POST·PATCH·DELETE`는 `403 FORBIDDEN_ACTION`으로 막아야 하는지, 아니면 사용자가 직접 생성·수정·삭제할 수 있도록 허용하는지 확정이 필요합니다.
3. **날씨 조회(`GET /api/weather?city=`) 인증 및 파라미터 규칙**: 비로그인 사용자에게도 허용할지(현재는 `02_design.md` 기준에 맞춰 로그인 필수 `401`로 지정), 그리고 `city`가 빈 값(`?city=`)일 때 기본 도시(예: `Seoul`)를 쓸지 `400 INVALID_QUERY`를 반환할지 확인이 필요합니다.
4. **각 리소스(`tasks`, `memos`, `events`, `logs`, `decisions`)의 정확한 필드 목록**: 본 문서에 기재한 예시 필드(`due_date`, `description`, `outcome`, `reason` 등) 중 제외하거나 추가해야 할 필드명(및 `steps[]` 내부 필드 구조, `risk_level` 값 기준)을 확정해 주세요.
5. **거절·취소 상태 전이 API 분리 여부**: 승인 대기 중인 Plan을 사용자가 **거절(주먹)**하거나 **취소(손바닥)**했을 때 `POST /api/assistant/execute`에 `{ approved: false, action: "reject" | "cancel" }`로 전달할지, 아니면 별도 상태 변경 없이 클라이언트 처리(또는 전용 엔드포인트)로 둘지 확인이 필요합니다. (`03_contract.md`에 없는 경로를 임의로 추가할 수 없으므로 `execute` 본문 확장 여부가 중요합니다.)
6. **회원가입·로그인 후 `403` vs `404` 적용 기준**: 타인 자원 접근은 `404`로 비노출 처리하도록 지정했는데, `403`은 구체적으로 어떤 API 시나리오(예: Won't 명령 거절, 서버 전용 로그 수정 시도 등)에 사용할지 확인이 필요합니다.
