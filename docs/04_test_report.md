# QA 테스트 결과 보고서 (`docs/04_test_report.md`)

> **작성자 역할**: 코드베이스를 처음 검토하는 QA 엔지니어  
> **기준 문서**: [`docs/01_requirements.md`](./01_requirements.md), [`docs/02_design.md`](./02_design.md), [`docs/03_contract.md`](./03_contract.md)  
> **검증 대상**: `src/`, `server/`, `tests/` (소스 코드 및 기존 테스트 무수정 원칙 준수)  
> **점검 일시**: 2026-12-02

---

## 1. 테스트 실행 환경 및 종합 요약

### 1.1 수행 범위 및 방식
1. **기존 자동화 테스트 실행**: `npm test` (10개 테스트 파일, 17개 테스트 케이스) 실행 → **17/17 통과**, `npm run build` (`tsc -b && vite build`) → **성공**
2. **QA 독립 검증 프로브 실행**: 기존 코드·테스트를 수정하지 않고, `pg-mem` + 실제 `createApp()` Express 서버 + 유틸 모듈을 호출하는 외부 검증 스크립트로 경계값·오류 경로·상태 전이 21개 항목 추가 실측
3. **코드 정적 대조 검증**: `docs/01_requirements.md`, `docs/02_design.md`, `docs/03_contract.md` 대비 `server/`·`src/` 구현 누락·불일치 확인
4. **미실행 범위**: 물리 웹캠(`@mediapipe/tasks-vision` 실시간 프레임), 실제 브라우저 마이크(`Web Speech API` 런타임), 브라우저 DOM 클릭 E2E는 헤드리스 터미널 환경 제약으로 **`미실행`**으로 구분 표기했습니다.

### 1.2 카테고리별 결과 집계

| 번호 | 테스트 영역 | 전체 | 통과 | 실패 | 미실행 |
| :---: | :--- | :---: | :---: | :---: | :---: |
| 1-1 | 상태 전이 — 인증 상태 기계 (11개 전이) | 11 | 9 | 2 | 0 |
| 1-2 | 상태 전이 — 명령 상태 기계 (23개 전이) | 23 | 9 | 6 | 8 |
| 1-3 | 상태 전이 — 제스처 상태 기계 (7개 전이) | 7 | 6 | 1 | 0 |
| 1-4 | 상태 전이 — 얼굴 존재 상태 기계 (5개 전이) | 5 | 5 | 0 | 0 |
| 2 | 인증 경계 (비밀번호 7/8자, 이메일 형식, 재가입) | 5 | 4 | 1 | 0 |
| 3 | 권한 (비로그인 401 / 타 계정 자원 404) | 5 | 5 | 0 | 0 |
| 4 | 승인 (미승인 0회 / 거절 후 불변 / 승인 후 1회) | 5 | 4 | 1 | 0 |
| 5 | 음성 (권한 거부, 미지원 브라우저, 인식 실패 안내) | 5 | 2 | 1 | 2 |
| 6 | 제스처 (2초 미만 승인 불가, 오인식 시 취소 가능) | 5 | 4 | 0 | 1 |
| 7 | 얼굴 감지 (60초 후 가림, 복귀 시 해제) | 4 | 3 | 0 | 1 |
| 8 | 실시간 SSE (두 창 3초 이내 반영, 타 계정 미수신) | 4 | 3 | 1 | 0 |
| 9 | 실패 경로 (날씨 타임아웃, DB 연결 실패, 토큰 만료) | 5 | 4 | 1 | 0 |
| 10 | 새로 고침 · 재로그인 후 데이터 유지 | 3 | 2 | 0 | 1 |
| **합계** | **총 테스트 케이스** | **87** | **60** | **14** | **13** |

---

## 2. 결함 목록 (재현 가능한 결함 보고서 — 수정 코드 없음)

> **작성 기준**: 아래 결함 목록은 제3절 테스트 케이스 표의 **실패 케이스 14건 전체**를 매핑해 작성했습니다.  
> **심각도 기준**: `상`(핵심 기능 동작 불가·명세 핵심 안전장치 누락), `중`(부분 흐름·동기화·세션 정리 장애), `하`(경계값·UI 초기화·문구 불일치)  
> **발생 공정 분류**: `요구` · `설계` · `구현` · `테스트`  
> **제약 준수**: 수정 코드는 제시하지 않으며, 모든 원인은 검증 전 **[가설]**로만 표기합니다.

### 2.1 결함 목록 요약 표

| DEF 번호 | 관련 실패 케이스 ID | 심각도 | 발생 공정 | 결함 요약 |
| :---: | :--- | :---: | :---: | :--- |
| `DEF-01` | `SM-CMD-01`, `VOICE-04` | 상 | 구현 | 음성 훅 리렌더 시 음성 인식·5초 타이머·음성 응답 즉시 중단 |
| `DEF-02` | `APPR-05` | 상 | 구현 | `update_*` 변경 명령 해석 후 승인 실행 시 `400 INVALID_INPUT` 실패 |
| `DEF-03` | `SM-CMD-11`, `SM-CMD-21` | 상 | 구현 | `해석 중` 및 `실행 중` API 요청 5초 타임아웃 미적용 |
| `DEF-04` | `SM-CMD-14`, `SM-CMD-19` | 상 | 구현 | `질문 대기` 및 `승인 대기` 5초 무응답 타임아웃 미구현 |
| `DEF-05` | `SM-CMD-10` | 중 | 구현 | `해석 중` 상태에서 취소(`대기` 복귀) 불가 |
| `DEF-06` | `SM-AUTH-11`, `FAIL-05` | 중 | 구현 | `세션 만료` 시 로그아웃 `401` 반환(만료 쿠키 미정리) 및 일부 UI 401 미전이 |
| `DEF-07` | `SSE-04` | 중 | 설계 | 다중 창에서 계획 카드 취소 시 다른 창 SSE 미동기화 |
| `DEF-08` | `SM-AUTH-06` | 하 | 구현 | `가입 중`에서 가입 취소(로그인 탭 복귀) 시 입력값 미초기화 |
| `DEF-09` | `SM-GES-02` | 하 | 구현 | 제스처 상태 기계 `nowMs = 0` 경계값 및 0.5초 미만 변경 시 `ignored` 전이 누락 |
| `DEF-10` | `AUTH-05` | 하 | 구현 | 로그인 실패(`401`) 응답 메시지가 API 계약서 문구와 불일치 |

### 2.2 결함별 상세 보고서

#### `DEF-01` — 음성 훅 리렌더 시 음성 인식·5초 타이머·음성 응답 즉시 중단
- **관련 실패 케이스 ID**: `SM-CMD-01`, `VOICE-04`
- **심각도**: 상
- **발생 공정**: 구현
- **재현 단계**:
  1. Web Speech API를 지원하는 브라우저에서 로그인 후 `대기` 화면으로 이동한다.
  2. 하단 입력 바의 `듣기` 버튼을 클릭해 음성 인식을 시작한다(또는 `읽기 켜짐` 상태에서 텍스트 명령을 전송해 음성 응답을 유도한다).
  3. 별도로 Node 환경에서 `src/utils/voice.ts`의 `getDefaultVoiceHost()`를 연속 2회 호출해 반환 객체 참조(`h1 === h2`)를 비교하고, `src/hooks/useVoiceAssistant.ts`의 `useEffect` 의존성 구성을 확인한다.
- **기대 결과**: `듣기` 버튼 클릭 시 `듣는 중` 상태를 유지하며 5초 무음 시 타임아웃 안내가 표시되어야 하고, `읽기 켜짐` 상태에서는 한국어 존댓말 응답 음성이 끝까지 재생되어야 한다.
- **실제 결과**: `getDefaultVoiceHost()` 호출마다 서로 다른 객체 참조가 반환(`h1 !== h2`)되며, `setIsListening(true)` 또는 `setMessages(...)`로 리렌더가 발생하는 즉시 클린업이 실행되어 5초 타이머 취소(`clearTimer`), 인식 강제 중단(`recognition.abort()`), 음성 합성 취소(`cancelKoreanSpeech`)가 연쇄 호출된다.
- **원인 가설**: **[가설]** `useVoiceAssistant`가 `host` 인자를 전달받지 않는 기본 경로에서 `getDefaultVoiceHost()` 반환값을 메모이제이션하지 않은 채 언마운트 정리용 `useEffect`의 의존성 배열에 포함했기 때문에, 매 리렌더마다 정리 함수가 실행되는 것으로 추정됩니다.

#### `DEF-02` — `update_*` 변경 명령 해석 후 승인 실행 시 `400 INVALID_INPUT` 실패
- **관련 실패 케이스 ID**: `APPR-05`
- **심각도**: 상
- **발생 공정**: 구현
- **재현 단계**:
  1. 테스트 계정(`qa1@example.com`)으로 가입·로그인한 뒤 `POST /api/tasks`로 제목이 `"우유 사기"`인 할 일을 생성한다.
  2. `POST /api/assistant/interpret`에 `{ "text": "우유 사기 할 일 수정해 줘" }`를 전송해 반환된 계획(`intent: "update_task"`, `status: "awaiting_approval"`)의 `plan.id`를 확보한다.
  3. `POST /api/assistant/execute`에 `{ "plan_id": "<plan.id>", "approved": true }`를 전송한다.
- **기대 결과**: 승인된 변경 계획이 1회 정상 실행되어 `200 OK`를 반환하고, 대상 항목 갱신 및 `completed` 실행 로그가 기록되어야 한다.
- **실제 결과**: `400 Bad Request` (`error.code: "INVALID_INPUT"`, `error.message: "현재 실행할 수 없는 명령 유형입니다."`)가 반환되며, 해당 계획 상태는 `failed`로 전이한다.
- **원인 가설**: **[가설]** 명령 해석기(`server/utils/interpreter.ts`)에는 수정 키워드에 대한 `update_task`·`update_event`·`update_memo` 의도 생성 로직이 포함되어 있으나, 실행 라우터(`server/routes/assistant.ts`)의 `runApprovedPlan`에는 생성·완료·삭제 의도만 구현되고 `update_*` 분기가 누락된 것으로 추정됩니다.

#### `DEF-03` — `해석 중` 및 `실행 중` API 요청 5초 타임아웃 미적용
- **관련 실패 케이스 ID**: `SM-CMD-11`, `SM-CMD-21`
- **심각도**: 상
- **발생 공정**: 구현
- **재현 단계**:
  1. 로그인 상태에서 `/api/assistant/interpret` 또는 `/api/assistant/execute` 응답이 5초를 초과해 지연되도록 네트워크를 지연시킨다.
  2. 텍스트 명령을 전송해 `해석 중` 상태에 진입하거나, 승인 대기 카드를 승인해 `실행 중` 상태에 진입한다.
  3. 5초 이상 경과 시 상태 전이 및 오류 안내 표시 여부를 관찰한다.
- **기대 결과**: `docs/02_design.md` §2.2에 따라 5초 경과 시 진행 중인 요청이 중단되고 존댓말 지연/실패 안내와 함께 `실패` 상태로 전이해야 한다.
- **실제 결과**: 5초가 경과해도 요청이 자동 중단되지 않으며, 서버 응답이 도착할 때까지 `해석 중` 또는 `실행 중` 상태가 무기한 유지된다.
- **원인 가설**: **[가설]** 프런트엔드 공통 요청 유틸(`src/api/client.ts`)이 요청별 타임아웃이나 중단 신호 없이 기본 `fetch`만 호출하도록 구현되어, `해석 중`·`실행 중`의 5초 제한이 적용되지 않은 것으로 추정됩니다.

#### `DEF-04` — `질문 대기` 및 `승인 대기` 5초 무응답 타임아웃 미구현
- **관련 실패 케이스 ID**: `SM-CMD-14`, `SM-CMD-19`
- **심각도**: 상
- **발생 공정**: 구현
- **재현 단계**:
  1. 로그인 상태에서 `"그거 해 줘"`를 전송해 `질문 대기`(`clarifying`) 카드를 표시하거나, `"우유 사기"`를 전송해 `승인 대기`(`awaiting_approval`) 계획 카드를 표시한다.
  2. 추가 답변이나 승인·거절·취소 입력을 하지 않은 채 5초 이상 대기한다.
  3. 화면 상태, 오류 안내 문구, 계획 상태 변화를 확인한다.
- **기대 결과**: `FR-09`, `FR-10` 및 `docs/02_design.md` §2.2에 따라 5초 경과 시 시간 초과 안내가 표시되고 데이터 변경 없이 `실패` 상태로 전이해야 한다.
- **실제 결과**: 5초가 지나도 아무런 상태 전이나 시간 초과 안내가 발생하지 않으며, 질문 카드·승인 대기 카드가 계속 남아 있다.
- **원인 가설**: **[가설]** 5초 타이머가 음성 듣기 훅(`useVoiceAssistant.ts`)에만 구현되었고, `App.tsx`의 `activePlan` 상태(`clarifying`, `awaiting_approval`) 및 서버 계획 유효 시간 검증에는 타이머 로직이 구현되지 않은 것으로 추정됩니다.

#### `DEF-05` — `해석 중` 상태에서 취소(`대기` 복귀) 불가
- **관련 실패 케이스 ID**: `SM-CMD-10`
- **심각도**: 중
- **발생 공정**: 구현
- **재현 단계**:
  1. 로그인 상태에서 `/api/assistant/interpret` 응답이 지연되는 환경에서 텍스트 명령을 전송해 `해석 중` 상태에 진입한다.
  2. 응답 도착 전에 UI에서 취소를 시도하거나 손바닥 제스처(취소)를 확정한다.
- **기대 결과**: 진행 중인 해석 요청이 즉시 중단되고 상태가 초기화되어 `대기` 상태로 복귀해야 한다.
- **실제 결과**: `해석 중` 상태에서는 취소 버튼이 제공되지 않으며, 손바닥 제스처로 취소 핸들러가 호출되어도 진행 중인 해석 요청이 중단되지 않고 `해석 중` 상태가 유지된다.
- **원인 가설**: **[가설]** 취소 핸들러(`handleCancelPlan`)가 이미 생성된 `activePlan`이 존재할 때만 동작하도록 조건이 제한되어 있고, 진행 중인 해석 요청을 중단할 수 있는 요청 취소 핸들이 연결되지 않은 것으로 추정됩니다.

#### `DEF-06` — `세션 만료` 시 로그아웃 `401` 반환(만료 쿠키 미정리) 및 일부 UI 401 미전이
- **관련 실패 케이스 ID**: `SM-AUTH-11`, `FAIL-05`
- **심각도**: 중
- **발생 공정**: 구현
- **재현 단계**:
  1. 테스트 계정(`qa1@example.com`)에 대해 만료된 JWT(`expiresIn: -30`)를 생성해 `Cookie: vivi_token=<만료토큰>` 헤더로 `POST /api/auth/logout`을 호출한다.
  2. 응답 상태 코드, `error.code`, `Set-Cookie` 헤더를 확인한다.
  3. 로그인 화면에서 세션이 만료된 상태로 `TimelinePanel` 목록/CRUD 요청 또는 계획 카드 `거절` 요청을 실행해 `401 SESSION_EXPIRED` 수신 시 화면 인증 상태를 확인한다.
- **기대 결과**: ① `POST /api/auth/logout`이 `200 OK`와 함께 만료 쿠키 삭제 헤더(`Set-Cookie: vivi_token=;`)를 반환해 `비로그인`으로 전이해야 한다. ② `TimelinePanel`과 `거절` 요청에서 `401 SESSION_EXPIRED` 수신 시 화면이 `session_expired` 상태로 전환되어야 한다.
- **실제 결과**: ① `POST /api/auth/logout`이 `401 SESSION_EXPIRED`를 반환하고 `Set-Cookie`가 비어(`[]`) 만료 쿠키가 유지되며, UI의 `session_expired` 화면에도 로그아웃/초기화 버튼이 없다. ② `TimelinePanel` 및 `handleRejectPlan`은 오류 문구만 표시하고 `session_expired`로 전이하지 않는다.
- **원인 가설**: **[가설]** `/api/auth/logout` 라우트에 다른 보호 API와 동일한 `requireAuth` 미들웨어가 적용되어 만료 토큰을 일괄 차단하고 있으며, 프런트엔드에서도 401 세션 만료 처리가 공통 계층이 아닌 일부 호출부(`interpret`, `approve`)에만 개별 배치되어 누락이 생긴 것으로 추정됩니다.

#### `DEF-07` — 다중 창에서 계획 카드 취소 시 다른 창 SSE 미동기화
- **관련 실패 케이스 ID**: `SSE-04`
- **심각도**: 중
- **발생 공정**: 설계
- **재현 단계**:
  1. 동일 계정 A로 브라우저 창 1과 창 2를 열어 `/api/stream` SSE 연결을 유지한다.
  2. 창 1에서 `"우유 사기"`를 입력해 양쪽 창 모두에 `승인 대기` 계획 카드가 표시되게 한다.
  3. 창 1에서 `취소` 버튼(또는 손바닥 제스처)을 실행한 뒤 3초 이상 창 2를 관찰한다.
- **기대 결과**: 창 1의 취소 동작이 3초 이내에 창 2로 전파되어 창 2의 계획 카드도 닫히고 `대기` 상태로 동기화되어야 한다.
- **실제 결과**: 창 1의 계획 카드만 닫히고, DB의 `plans.status`는 `awaiting_approval`로 남으며 창 2에는 SSE 이벤트가 전달되지 않아 승인 대기 카드가 유지된다.
- **원인 가설**: **[가설]** API 계약서(`docs/03_contract.md` §7 #5)에서 거절(`reject`)과 달리 취소(`cancel`)를 서버 API로 전송할지 클라이언트 처리로 둘지 확정되지 않은 상태에서 구현이 진행되어, 취소가 서버 상태 갱신 및 SSE `plan.updated` 발행 경로와 분리된 것으로 추정됩니다.

#### `DEF-08` — `가입 중`에서 가입 취소(로그인 탭 복귀) 시 입력값 미초기화
- **관련 실패 케이스 ID**: `SM-AUTH-06`
- **심각도**: 하
- **발생 공정**: 구현
- **재현 단계**:
  1. `비로그인` 화면에서 `회원가입` 탭을 클릭해 `가입 중` 상태로 이동한다.
  2. 이메일 입력란에 `qa1@example.com`, 비밀번호 입력란에 임의 문자열을 입력한다.
  3. 제출하지 않고 `로그인` 탭을 클릭해 `비로그인` 상태로 돌아온다.
- **기대 결과**: `docs/02_design.md` §1.2에 따라 입력했던 이메일과 비밀번호가 모두 초기화되고 빈 로그인 폼이 표시되어야 한다.
- **실제 결과**: `로그인` 탭으로 전환된 이후에도 회원가입 중 입력한 이메일·비밀번호 값이 입력란에 그대로 남아 있다.
- **원인 가설**: **[가설]** `AuthPanel`이 로그인과 회원가입 입력 폼을 동일한 로컬 state(`email`, `password`)로 공유하면서, 모드 전환 시 입력 상태를 리셋하는 처리가 누락된 것으로 추정됩니다.

#### `DEF-09` — 제스처 상태 기계 `nowMs = 0` 경계값 및 0.5초 미만 변경 시 `ignored` 전이 누락
- **관련 실패 케이스 ID**: `SM-GES-02`
- **심각도**: 하
- **발생 공정**: 구현
- **재현 단계**:
  1. `createGestureStateMachine()`으로 상태 기계 인스턴스를 생성한다.
  2. `sm.tick('reject', 0)`을 호출한 뒤 200ms 경과 시점에 `sm.tick(null, 200)`을 호출해 반환된 `state`를 확인한다.
  3. 별도로 `sm.tick('reject', 1000)` 호출 후 200ms 경과 시점에 `sm.tick('cancel', 1200)`을 호출해 반환된 `state`를 확인한다.
- **기대 결과**: 유지 시간 0.5초 미만 이탈 시 `state: 'ignored'`로 전이해야 하며, 0.5초 미만 제스처 변경 시에도 `docs/02_design.md` §3.2의 무시 전이 규칙과 일관되게 동작해야 한다.
- **실제 결과**: ① 시작 시각이 `0`이면 200ms 이탈 시 `'ignored'`가 아닌 `'idle'`이 반환된다. ② 0.5초 미만 유지 중 다른 제스처로 변경 시 `'ignored'` 상태를 거치지 않고 즉시 새 제스처의 `'candidate'`가 반환된다.
- **원인 가설**: **[가설]** `src/utils/gesture.ts`가 후보 시작 여부를 미설정 값 `0`과 `candidateStartMs > 0` 조건으로 판별하여 유효한 타임스탬프 `0`을 미시작으로 간주했으며, 제스처 전환 분기에서는 `ignored` 전이를 생략하고 바로 다음 후보로 넘기도록 구현된 것으로 추정됩니다.

#### `DEF-10` — 로그인 실패(`401`) 응답 메시지가 API 계약서 문구와 불일치
- **관련 실패 케이스 ID**: `AUTH-05`
- **심각도**: 하
- **발생 공정**: 구현
- **재현 단계**:
  1. `qa1@example.com` 계정을 등록한다.
  2. `POST /api/auth/login`에 틀린 비밀번호 또는 미가입 이메일(`missing@example.com`)을 전송한다.
  3. 응답 본문의 `error.message`를 `docs/03_contract.md` §2.2와 비교한다.
- **기대 결과**: `docs/03_contract.md` §2.2에 정의된 `"이메일 또는 비밀번호가 올바르지 않습니다."`를 반환해야 한다.
- **실제 결과**: `401 INVALID_CREDENTIALS` 통일 응답은 유지되나, `error.message`가 `"이메일 또는 비밀번호가 맞지 않아요"`로 반환된다.
- **원인 가설**: **[가설]** 인증 라우터(`server/routes/auth.ts`)의 통일 실패 메시지 상수를 작성할 때 계약서의 합쇼체 문구 대신 해요체 문구가 적용되었고, 기존 단위 테스트(`tests/auth.test.ts`)도 구현 문구에 맞춰 작성되어 계약 불일치가 검출되지 않은 것으로 추정됩니다.

---

## 3. 영역별 상세 테스트 케이스 표

### 1. 상태 전이 (기계 4개 모두 — 전이마다 1개)

#### 1-1. 인증 상태 기계 (`docs/02_design.md` §1.2 — 11개 전이)

| ID | 사전 조건 | 입력 | 기대 결과 | 결과 | 비고 (실측 근거) |
| :--- | :--- | :--- | :--- | :---: | :--- |
| `SM-AUTH-01` | 인증 상태 `비로그인` | 회원가입 탭 클릭 (`가입 시작`) | 회원가입 입력 폼 표시, 다음 상태 `가입 중` | 통과 | `AuthPanel.tsx` L44-53, `App.tsx` L293-297 확인 |
| `SM-AUTH-02` | `비로그인`, 가입된 계정(`qa1@example.com`) 존재 | `POST /api/auth/login`에 올바른 이메일·비밀번호 전송 | `200 OK`, `httpOnly` JWT 쿠키 발급, 다음 상태 `로그인됨` | 통과 | `auth.test.ts` 및 QA 프로브 통과 |
| `SM-AUTH-03` | `비로그인` | `POST /api/auth/login`에 미가입 이메일 또는 틀린 비밀번호 전송 | `401 INVALID_CREDENTIALS`, 쿠키 미발급, 한국어 오류 안내, 상태 `비로그인` 유지 | 통과 | `auth.test.ts` 통과 (단 문구 세부 차이는 `AUTH-05` 참조) |
| `SM-AUTH-04` | `가입 중` | `POST /api/auth/signup`에 미중복 유효 이메일 + 8자 이상 비밀번호 제출 | `201 Created`, `bcrypt` 해시 저장, `httpOnly` JWT 쿠키 발급, 다음 상태 `로그인됨` | 통과 | `auth.test.ts` 및 QA 프로브 `AUTH-PW-8` 통과 |
| `SM-AUTH-05` | `가입 중` | `POST /api/auth/signup`에 7자 비밀번호 또는 중복 이메일 제출 | `400 INVALID_INPUT` 또는 `409 EMAIL_ALREADY_EXISTS`, 계정 미생성, 상태 `가입 중` 유지 | 통과 | `auth.test.ts` 및 QA 프로브 통과 |
| `SM-AUTH-06` | `가입 중`, 이메일·비밀번호 입력란에 값 입력됨 | 로그인 탭 클릭 (`가입 취소`) | 입력 내용 초기화 후 로그인 화면 복귀, 다음 상태 `비로그인` | 실패 | `App.tsx`는 `logged_out`으로 전환하나 `AuthPanel.tsx` L23-24의 `email`·`password` state를 초기화하지 않음 |
| `SM-AUTH-07` | `로그인됨` (유효 JWT 쿠키 보유) | `POST /api/auth/logout` 호출 | `200 OK`, `vivi_token=;` 쿠키 삭제, SSE 종료, 민감 화면 비움, 다음 상태 `비로그인` | 통과 | `auth.test.ts` 및 `App.tsx` L322-348 확인 |
| `SM-AUTH-08` | `로그인됨`, JWT가 만료된 상태 | `GET /api/auth/me` 또는 `POST /api/assistant/interpret`·`execute` 호출 | `401 SESSION_EXPIRED` 감지, 보호 화면 잠금 및 재로그인 안내, 다음 상태 `세션 만료` | 통과 | `auth.test.ts` 통과, `App.tsx` L86-88/205-209/284-290/412-416 확인 (단 `TimelinePanel`·`handleRejectPlan`은 미전이) |
| `SM-AUTH-09` | `세션 만료` | `POST /api/auth/login`에 올바른 이메일·비밀번호 제출 (`재로그인 요청`) | `200 OK`, 새 `httpOnly` JWT 쿠키 발급, SSE 재연결, 다음 상태 `로그인됨` | 통과 | `auth.test.ts`, QA 프로브 `PERSIST-REFRESH-RELOGIN`, `App.tsx` L299-310 확인 |
| `SM-AUTH-10` | `세션 만료` | `POST /api/auth/login`에 틀린 비밀번호 제출 (`재로그인 요청 [인증 실패]`) | `401 INVALID_CREDENTIALS`, 쿠키 미발급, 오류 안내, 상태 `세션 만료` 유지 | 통과 | `App.tsx` L299-317에서 오류 시 `authState` 변경 없이 `session_expired` 유지 |
| `SM-AUTH-11` | `세션 만료` (만료 JWT 쿠키 보유) | `POST /api/auth/logout` 호출 (`로그아웃 또는 초기화`) | 만료 쿠키 정리(`Set-Cookie: vivi_token=;`), `200 OK`, 비로그인 화면 이동, 다음 상태 `비로그인` | 실패 | QA 프로브 `AUTH-EXPIRED-LOGOUT` 실측: `requireAuth`로 인해 `401 SESSION_EXPIRED` 반환, `Set-Cookie=[]`. UI에도 초기화 버튼 없음 |

#### 1-2. 명령 상태 기계 (`docs/02_design.md` §2.2 — 23개 전이)

| ID | 사전 조건 | 입력 | 기대 결과 | 결과 | 비고 (실측 근거) |
| :--- | :--- | :--- | :--- | :---: | :--- |
| `SM-CMD-01` | `로그인됨`, `대기`, 가림 아님, 마이크 사용 가능 | '듣기' 버튼 클릭 | Web Speech API 음성 인식 시작, 듣기 표시 활성화, 다음 상태 `듣는 중` | 실패 | `useVoiceAssistant.ts` L39 `getDefaultVoiceHost()`가 매 렌더 새 참조 반환(QA 프로브 `VOICE-HOST-STABILITY` 실패) → `setIsListening(true)` 리렌더 즉시 클린업이 `recognition.abort()` 호출 |
| `SM-CMD-02` | `로그인됨`, `대기` | 텍스트 명령 `"우유 사기"` 입력 후 전송 | 입력 텍스트 기록, 해석 API 호출, 다음 상태 `해석 중` | 통과 | `App.tsx` L131-177, `interpret_crud.test.ts` 통과 |
| `SM-CMD-03` | `듣는 중` | 브라우저 `SpeechRecognition.onresult`로 비어있지 않은 텍스트 수신 | 인식 텍스트 화면 표시, 명령 해석 시작, 다음 상태 `해석 중` | 미실행 | 브라우저 Web Speech 런타임 미실행 (`useVoiceAssistant.ts` L153-165 연결은 존재하나 `SM-CMD-01` 결함 영향) |
| `SM-CMD-04` | `듣는 중` | 손바닥 제스처 확정 또는 취소 버튼 / `ESC` 입력 | 음성 인식 즉시 중단, 입력 상태 초기화, 다음 상태 `대기` | 미실행 | 브라우저 런타임 미실행 (`InputBar.tsx` L44-49 `ESC`, `App.tsx` L359-361 `stopListening` 코드 존재) |
| `SM-CMD-05` | `듣는 중` | 5초 무음 타임아웃 또는 `onerror`(권한/장치 오류) 발생 | 음성 인식 중단, 존댓말 오류 안내, 다음 상태 `실패` | 미실행 | 브라우저 런타임 미실행 (`useVoiceAssistant.ts` L167-220 구현 존재하나 `SM-CMD-01`의 `clearTimer()` 조기 실행 결함 영향) |
| `SM-CMD-06` | `해석 중` | 모호한 명령 `"그거 해 줘"` 해석 완료 | `intent: "clarify"`, `status: "clarifying"`, 확인 질문 생성·표시, 다음 상태 `질문 대기` | 통과 | `interpret_crud.test.ts` L124-133 통과 |
| `SM-CMD-07` | `해석 중` | 변경/생성 명령 `"내일 오후 3시 치과 예약"` 해석 완료 | `requires_approval: true`, `status: "awaiting_approval"`, 계획 카드 생성, 다음 상태 `승인 대기` | 통과 | `interpret_crud.test.ts` L80-94 통과 |
| `SM-CMD-08` | `해석 중` | 단순 조회 명령 `"오늘 할 일 보여줘"` 또는 `"오늘 서울 날씨 알려 줘"` 해석 완료 | `requires_approval: false`, `status: "completed"`, `실행 중` 미경유, 다음 상태 `완료` | 통과 | `interpret_crud.test.ts` L141-159 통과 |
| `SM-CMD-09` | `해석 중` | Won't 명령 `"구글 캘린더 연동해 줘"` 해석 완료 | `403 UNSUPPORTED_COMMAND`, 거절 사유 존댓말 안내, 다음 상태 `실패` | 통과 | QA 프로브 `CMD-WONT-403` 통과 |
| `SM-CMD-10` | `해석 중` (서버 응답 대기 중) | 손바닥 제스처 확정 또는 취소 버튼 클릭 | 진행 중 해석 요청 중단, 상태 초기화, 다음 상태 `대기` | 실패 | `src/api/client.ts`·`App.tsx`에 `AbortController` 기반 요청 중단 및 `해석 중` 취소 수단 미구현 |
| `SM-CMD-11` | `해석 중` | `/api/assistant/interpret` 응답 5초 이상 지연 | 5초 타임아웃으로 요청 중단, 지연 오류 안내, 다음 상태 `실패` | 실패 | `src/api/client.ts` `requestJson`에 5초 타임아웃 로직 미구현 |
| `SM-CMD-12` | `질문 대기` (`clarifying` Plan 보유) | 추가 답변 `"내일 오후 3시 치과 예약"` 입력 (`context_plan_id` 포함) | 이전 맥락과 결합 후 재해석, 다음 상태 `해석 중` → `승인 대기` | 통과 | `interpret_crud.test.ts` L135-138 통과 |
| `SM-CMD-13` | `질문 대기` | "질문 취소" 버튼 클릭 또는 손바닥 제스처 확정 | 질문 흐름 종료, 변경 없이 초기화, 다음 상태 `대기` | 미실행 | 브라우저 DOM 미실행 (`AssistantStage.tsx` L224-226, `App.tsx` L350-370 코드 확인) |
| `SM-CMD-14` | `질문 대기` | 5초 동안 무응답 경과 | 응답 시간 초과 안내, 데이터 변경 없음, 다음 상태 `실패` | 실패 | `App.tsx`·`AssistantStage.tsx`·서버 어디에도 `질문 대기` 5초 타임아웃 미구현 |
| `SM-CMD-15` | `승인 대기` (`awaiting_approval` Plan 보유) | 엄지 척 2초 확정 또는 승인 버튼/음성 `"승인"` (`approved: true`) | 승인 확인, `POST /api/assistant/execute` 호출, `plans.status = 'executing'`, 다음 상태 `실행 중` | 통과 | `execute.test.ts` L162-175 및 `App.tsx` L392-398 통과 |
| `SM-CMD-16` | `승인 대기` | 검지 제스처 확정 또는 "다음" 버튼 / 음성 `"다음"` | 다음 계획 단계/항목으로 포커스 이동, 상태 `승인 대기` 유지 | 미실행 | 브라우저 DOM 미실행 (`App.tsx` L372-390 `focusedStepIndex` 순환 구현 확인) |
| `SM-CMD-17` | `승인 대기` | 주먹 제스처 확정 또는 "거절" 버튼 (`approved: false, action: "reject"`) | 실행 중단, 거절 로그·결정 일지 기록, 대상 데이터 불변, 다음 상태 `실패`(`rejected`) | 통과 | `execute.test.ts` L137-160 통과 (단 UI는 `실패` 표시 대신 바로 `대기 중`으로 전환됨) |
| `SM-CMD-18` | `승인 대기` | 손바닥 제스처 확정 또는 "취소" 버튼 / 음성 `"취소"` | 계획 카드 닫기, 실행 없이 초기화, 다음 상태 `대기` | 미실행 | 브라우저 DOM 미실행 (`App.tsx` L357-370 구현 확인; 단 DB `plans.status` 미갱신 및 타 창 미동기화 결함은 `SSE-04` 참조) |
| `SM-CMD-19` | `승인 대기` | 5초 동안 무응답 경과 | 승인 시간 초과 안내, 자동 미실행 처리, 다음 상태 `실패` | 실패 | `App.tsx`·`AssistantStage.tsx`·`server/routes/assistant.ts` 어디에도 `승인 대기` 5초 타임아웃 미구현 |
| `SM-CMD-20` | `실행 중` | 서버 실행 성공 (`200 OK`, `user_id` 검증 통과) | 실행 로그·결정 일지 저장, SSE 발행, 결과 표시, 다음 상태 `완료` | 통과 | `execute.test.ts` L162-200 통과 |
| `SM-CMD-21` | `실행 중` | 서버 오류(대상 미존재 404 등) 또는 실행 타임아웃 5초 발생 | 실패 로그 저장, 존댓말 오류 안내, 다음 상태 `실패` | 실패 | 서버 오류(404) 시 `plans.status='failed'`·실패 로그 저장은 QA 프로브 `CMD-EXEC-FAIL-LOG` 통과했으나, 클라이언트 5초 실행 타임아웃 미구현 |
| `SM-CMD-22` | `완료` | "닫기" 버튼 클릭 또는 새 명령 입력 | 완료 상태 정리 후 다음 명령 대기, 다음 상태 `대기` | 미실행 | 브라우저 DOM 미실행 (`AssistantStage.tsx` L343 `onDismissPlan` 구현 확인) |
| `SM-CMD-23` | `실패` | 확인 또는 새 명령 재시도 시작 | 오류 상태 정리 후 다음 명령 대기, 다음 상태 `대기` | 미실행 | 브라우저 DOM 미실행 (`App.tsx` L140·706에서 새 명령/듣기 시 `inputNotice` 초기화 확인; 단독 확인 버튼은 없음) |

#### 1-3. 제스처 상태 기계 (`docs/02_design.md` §3.2 — 7개 전이)

| ID | 사전 조건 | 입력 | 기대 결과 | 결과 | 비고 (실측 근거) |
| :--- | :--- | :--- | :--- | :---: | :--- |
| `SM-GES-01` | `감지 안 됨`(`idle`), 카메라 활성 | 등록 제스처(`approve`/`reject`/`cancel`/`next`) 감지 (`tick(gesture, t0)`) | 후보 지정 및 유지 타이머 시작, 다음 상태 `후보 인식`(`candidate`) | 통과 | `gesture.test.ts` L118 통과 |
| `SM-GES-02` | `후보 인식`(`candidate`) | 유지 0.5초 미만에서 손 사라짐 또는 제스처 변경 | 노이즈로 간주하여 이벤트 미발생, 다음 상태 `무시됨(0.5초 미만)`(`ignored`) | 실패 | 양수 시각 450ms 손 이탈은 `ignored` 통과(`gesture.test.ts` L119)하나, QA 프로브 `GESTURE-T0-EDGE`에서 `t=0` 시작 후 200ms 이탈 시 `candidateStartMs > 0` 조건 오류로 `idle` 반환 및 제스처 변경 시 `ignored` 미경유 |
| `SM-GES-03` | `후보 인식`(`candidate`, 엄지 척) | 0.5초 이상 ~ 2초 미만(예: 1.999초) 유지 후 손 내림 | 승인 미확정(`confirmedGesture: null`), 진행률 초기화, 다음 상태 `감지 안 됨`(`idle`) | 통과 | `gesture.test.ts` L123-135 통과 |
| `SM-GES-04` | `후보 인식`(`candidate`, 엄지 척) | 2.0초(`2000ms`) 이상 연속 유지 | 승인 이벤트 1회 발행(`confirmedGesture: 'approve'`), 다음 상태 `확정(2초 유지)`(`confirmed`) | 통과 | `gesture.test.ts` L138-144 통과 |
| `SM-GES-05` | `후보 인식`(`candidate`, 주먹·손바닥·검지) | 확정 유지 시간(`500ms`) 이상 연속 유지 | 거절·취소·다음 이벤트 1회 발행, 다음 상태 `확정(2초 유지)`(`confirmed`) | 통과 | `gesture.test.ts` L148-152 통과 |
| `SM-GES-06` | `확정(2초 유지)`(`confirmed`) | 동일 제스처 유지 후 손 내림(`tick(null, t)`) | 유지 중 중복 발행 0회, 손 내림 시 타이머·후보 리셋, 다음 상태 `감지 안 됨`(`idle`) | 통과 | `gesture.test.ts` L146 및 QA 프로브 `GESTURE-MISREC-CANCEL` 통과 |
| `SM-GES-07` | `무시됨(0.5초 미만)`(`ignored`) | 다음 틱(`tick(null, t)`) 즉시 초기화 | 후보·타이머 리셋, 다음 상태 `감지 안 됨`(`idle`) | 통과 | QA 프로브 `GESTURE-IGNORED-TO-IDLE` 통과 |

#### 1-4. 얼굴 존재 상태 기계 (`docs/02_design.md` §4.2 — 5개 전이)

| ID | 사전 조건 | 입력 | 기대 결과 | 결과 | 비고 (실측 근거) |
| :--- | :--- | :--- | :--- | :---: | :--- |
| `SM-FACE-01` | `있음`(`present`), 카메라 활성 | 얼굴 미감지 시작 (`tick(false, t0)`) | 부재 타이머 0초 시작, 가림 해제 유지, 다음 상태 `없음 60초 미만`(`absent_under_60`) | 통과 | `face_presence.test.ts` L17-21 통과 |
| `SM-FACE-02` | `없음 60초 미만`(`absent_under_60`) | 60초 미만(59.999초) 경과 시 얼굴 재감지 (`tick(true, t)`) | 부재 타이머 초기화, 화면·음성 정상 유지, 다음 상태 `있음`(`present`) | 통과 | `face_presence.test.ts` L23-42 통과 |
| `SM-FACE-03` | `없음 60초 미만`(`absent_under_60`) | 얼굴 미감지 60초(`60,000ms`) 도달 (`tick(false, t0 + 60000)`) | 화면 가림(`isMasked: true`), 음성 차단(`allowVoiceOutput: false`), `justMasked: true`, 다음 상태 `자리 이탈(가림)`(`away_masked`) | 통과 | `face_presence.test.ts` L55-60 통과 |
| `SM-FACE-04` | `자리 이탈(가림)`(`away_masked`) | 얼굴 재감지 (`tick(true, t1)`) | 화면 가림 자동 해제 절차 시작(`isMasked: false`, `justReturned: true`), 다음 상태 `복귀`(`returned`) | 통과 | `face_presence.test.ts` L70-74 및 QA 프로브 `FACE-RETURNED-VOICE` 통과 (참고: `returned` 틱에 이미 `allowVoiceOutput: true` 반환) |
| `SM-FACE-05` | `복귀`(`returned`) | 다음 프레임 자동 해제 완료 (`tick(true, t2)`) | 가림 오버레이 제거 완료, 음성 허용 복원, 다음 상태 `있음`(`present`) | 통과 | `face_presence.test.ts` L76-80 통과 |

---

### 2. 인증 경계 (비밀번호 7/8자, 이메일 형식, 재가입)

| ID | 사전 조건 | 입력 | 기대 결과 | 결과 | 비고 (실측 근거) |
| :--- | :--- | :--- | :--- | :---: | :--- |
| `AUTH-01` | 미가입 이메일 `qa1@example.com` | `POST /api/auth/signup` 비밀번호 7자(`"1234567"`) | `400 INVALID_INPUT`, 계정 미생성, 최소 8자 안내 | 통과 | `auth.test.ts` L67-75 및 QA 프로브 `AUTH-PW-7` 통과 |
| `AUTH-02` | 미가입 이메일 `qa1@example.com` | `POST /api/auth/signup` 비밀번호 8자(`"12345678"`) | `201 Created`, `httpOnly`/`SameSite=Lax`/`Max-Age=7200` 쿠키 발급, DB `bcrypt` 해시(`$2b$...`), 응답 평문/해시 비노출 | 통과 | `auth.test.ts` L85-125 및 QA 프로브 `AUTH-PW-8` 통과 |
| `AUTH-03` | 비로그인 | `POST /api/auth/signup`에 잘못된 이메일 6종(`""`, `"plain"`, `"user@"`, `"@example.com"`, `"a b@example.com"`, `"user@domain"`) + 유효 비밀번호 | 6종 모두 `400 INVALID_INPUT`, 계정 미생성 | 통과 | `auth.test.ts` L77-83 및 QA 프로브 `AUTH-EMAIL-BAD` 통과 |
| `AUTH-04` | `qa1@example.com` 이미 가입됨 | `POST /api/auth/signup`에 동일 이메일(`"qa1@example.com"`) 및 대소문자·공백 변형(`"  QA1@EXAMPLE.COM "`) 재가입 | 모두 `409 EMAIL_ALREADY_EXISTS`, 중복 계정 미생성 | 통과 | `auth.test.ts` L105-113 및 QA 프로브 `AUTH-DUP-EXACT-AND-CASE` 통과 |
| `AUTH-05` | `qa1@example.com` 가입됨 | `POST /api/auth/login`에 틀린 비밀번호 또는 미가입 이메일 입력 | `401 INVALID_CREDENTIALS`, 계약서(`docs/03_contract.md` §2.2) 문구 `"이메일 또는 비밀번호가 올바르지 않습니다."` 반환 | 실패 | QA 프로브 `AUTH-LOGIN-FAIL-MSG`: `401 INVALID_CREDENTIALS` 통일 응답은 맞으나 실제 메시지가 `"이메일 또는 비밀번호가 맞지 않아요"`로 계약 문구와 불일치 |

---

### 3. 권한 (비로그인 → 401 / 계정 A 자원을 B가 접근 → 404)

| ID | 사전 조건 | 입력 | 기대 결과 | 결과 | 비고 (실측 근거) |
| :--- | :--- | :--- | :--- | :---: | :--- |
| `PERM-01` | 비로그인 (쿠키 없음) | 보호 API 12종(`/api/auth/me`, `/api/auth/logout`, `/api/tasks`, `/api/memos`, `/api/events`, `/api/decisions`, `/api/logs`, `/api/decisions/kpt-draft`, `/api/assistant/interpret`, `/api/assistant/execute`, `/api/weather?city=Seoul`, `/api/stream`) 호출 | 12종 모두 `401 UNAUTHORIZED`, 사용자 데이터 미노출 | 통과 | `isolation.test.ts`, `sse.test.ts`, `weather.test.ts`, QA 프로브 `PERM-UNAUTH-ALL` 통과 |
| `PERM-02` | 계정 A가 5종 데이터(`tasks`, `memos`, `events`, `decisions`, `logs`) 생성 | 계정 B 쿠키로 5종 목록 `GET` 및 계정 A의 `:id`로 `GET`·`PATCH`·`DELETE` 요청 | 목록은 빈 배열(0건), 단건 `GET`/`PATCH`/`DELETE` 모두 `404 NOT_FOUND`, 계정 A 데이터 불변 | 통과 | `isolation.test.ts` L143-268 및 `decisions_kpt.test.ts` L125-153 통과 |
| `PERM-03` | 계정 A의 승인 대기 `plan_id` 존재 | 계정 B 쿠키로 `POST /api/assistant/execute` (승인 및 거절) 요청 | 모두 `404 NOT_FOUND`, DB 불변 | 통과 | `execute.test.ts` L120-134 통과 |
| `PERM-04` | 계정 A의 질문 대기 `plan_id` 존재 | 계정 B 쿠키로 `POST /api/assistant/interpret`에 `context_plan_id` 전달 | `404 NOT_FOUND` | 통과 | QA 프로브 `PERM-CROSS-CONTEXT-PLAN` 통과 |
| `PERM-05` | 계정 A의 `plan_id` 및 최근 7일 결정 일지 존재 | 계정 B 쿠키로 `plan_id` 참조 `POST /api/decisions`·`/api/logs` 및 `GET /api/decisions/kpt-draft` 호출 | 참조 생성은 `404 NOT_FOUND`, KPT 초안에 계정 A 기록 미포함 | 통과 | `isolation.test.ts` L270-298 및 `decisions_kpt.test.ts` L247-276 통과 |

---

### 4. 승인 (승인 없이 실행 0회 / 거절 후 불변 / 승인 후 1회)

| ID | 사전 조건 | 입력 | 기대 결과 | 결과 | 비고 (실측 근거) |
| :--- | :--- | :--- | :--- | :---: | :--- |
| `APPR-01` | `로그인됨`, `"우유 사기"` 해석으로 `awaiting_approval` Plan 생성 | ① `execute` 미호출 ② `execute`에 `approved` 누락 ③ `approved: false`만 전송 | `execute` 미승인 호출 시 `400 APPROVAL_REQUIRED`, `tasks` 0건, `action_logs` 0건 (실행 0회) | 통과 | `execute.test.ts` L90-118 통과 |
| `APPR-02` | `로그인됨`, `"내일 오후 3시 치과 예약"` `awaiting_approval` Plan 존재 | `POST /api/assistant/execute` (`approved: false, action: "reject"`) | `200 OK`, `plan.status = "rejected"`, `events` 0건(불변), 거절 로그·결정 일지 기록 | 통과 | `execute.test.ts` L136-160 통과 |
| `APPR-03` | `로그인됨`, `awaiting_approval` Plan 존재 | `POST /api/assistant/execute` (`approved: true`) 1회 호출 | `200 OK`, `plan.status = "completed"`, 대상 데이터 1건 반영 + 실행 로그 1건 + 결정 일지 1건 | 통과 | `execute.test.ts` L162-175 통과 |
| `APPR-04` | `APPR-03`에서 이미 완료된 Plan 존재 | 동일 `plan_id`로 `POST /api/assistant/execute` (`approved: true`) 재호출 | `409 INVALID_PLAN_STATE`, 추가 실행 0회 (총 실행 1회 유지) | 통과 | `execute.test.ts` L176-181 통과 (조회 Plan `requires_approval: false` 실행 시도도 `409` 차단) |
| `APPR-05` | `로그인됨`, `"우유 사기"` 할 일 존재 | `"우유 사기 할 일 수정해 줘"` 해석(`intent: "update_task"`, `awaiting_approval`) 후 `approved: true` 승인 실행 | 승인 후 변경 명령 1회 정상 실행 (`200 OK`) | 실패 | QA 프로브 `CMD-UPDATE-APPROVE-EXEC`: `runApprovedPlan`에 `update_task`/`update_event`/`update_memo` 미구현으로 `400 INVALID_INPUT` (`"현재 실행할 수 없는 명령 유형입니다."`) 실패 |

---

### 5. 음성 (권한 거부, 미지원 브라우저, 인식 실패 시 안내)

| ID | 사전 조건 | 입력 | 기대 결과 | 결과 | 비고 (실측 근거) |
| :--- | :--- | :--- | :--- | :---: | :--- |
| `VOICE-01` | `SpeechRecognition`·`speechSynthesis` 미존재 호스트 (`{}`) | `getSpeechRecognitionCtor`, `isSpeechSynthesisSupported`, `speakKoreanText` 호출 | 각각 `null`, `false`, `false` 반환 (예외 미발생) | 통과 | `voice.test.ts` L13-16 통과 |
| `VOICE-02` | Web Speech API 미지원 브라우저로 로그인 화면 접속 | 초기 렌더 및 '듣기'/'읽기' 버튼 상태 확인 | 듣기·읽기 버튼 비활성, 한국어 존댓말 미지원 안내 표시, 텍스트 입력창 정상 사용 가능 | 미실행 | 브라우저 런타임 미실행 (`useVoiceAssistant.ts` L46-50, `InputBar.tsx` L51·121 코드 존재) |
| `VOICE-03` | 마이크 권한이 거부된 브라우저 (`permissions: denied` 또는 `not-allowed`) | 권한 확인 또는 '듣기' 버튼 클릭 | `micPermissionDenied = true`, 듣기 버튼 비활성, `"마이크 권한이 거부되었습니다..."` 안내 및 텍스트 입력 유도 | 미실행 | 브라우저 런타임 미실행 (`useVoiceAssistant.ts` L83-93·176-182 코드 존재) |
| `VOICE-04` | Web Speech API 지원 브라우저, `useVoiceAssistant` 기본 호스트 사용 (`App.tsx`) | '듣기' 시작 후 5초 무음/`no-speech`/`audio-capture` 인식 실패 안내 및 응답 읽기(`speakReply`) 검증 | 5초 타임아웃 또는 원인별 존댓말 안내 표시, 응답 음성 정상 재생 | 실패 | `useVoiceAssistant.ts` L39·112-125 결함(QA 프로브 `VOICE-HOST-STABILITY` 실측 `h1 !== h2`): 매 리렌더마다 클린업이 `clearTimer()`, `recognition.abort()`, `cancelKoreanSpeech()`를 강제 실행해 듣기·5초 타이머·음성 응답이 즉시 중단됨 |
| `VOICE-05` | `speechSynthesis` 지원 모의 호스트 | `speakKoreanText('할 일 목록을 확인하실 수 있습니다.', host)` 및 `cancelKoreanSpeech(host)` 호출 | 기존 발화 `cancel()` 후 `lang = 'ko-KR'`로 `speak()` 호출, 취소 시 `cancel()` 재호출 | 통과 | `voice.test.ts` L42-66 통과 |

---

### 6. 제스처 (2초 미만 승인 불가, 오인식 시 취소 가능)

| ID | 사전 조건 | 입력 | 기대 결과 | 결과 | 비고 (실측 근거) |
| :--- | :--- | :--- | :--- | :---: | :--- |
| `GES-01` | 제스처 상태 기계 `idle` | 엄지 척 제스처를 0.45초, 1.5초, 1.999초 유지 후 손 내림 | 2초 미만에서는 `confirmedGesture: null` 유지, 승인 불가 | 통과 | `gesture.test.ts` L116-135 통과 |
| `GES-02` | 제스처 상태 기계 `idle` | ① 엄지 척 2.0초(`2000ms`) 유지 ② 계속 유지(`2200ms`) ③ 두 손 동시 노출 | ① `confirmedGesture: 'approve'` 1회 발행 ② 재발행 없음(`null`) ③ 두 손은 `null` 무시 | 통과 | `gesture.test.ts` L111-114·137-146 통과 |
| `GES-03` | 제스처 상태 기계 `candidate`(엄지 척 1.0초 오인식 중) | 2초 도달 전 손바닥(취소) 제스처로 변경해 0.5초 유지 후 손 내림 | 승인(`approve`) 미발행, 취소(`cancel`) 1회 확정 후 손 내림 시 `idle` 복귀 | 통과 | QA 프로브 `GESTURE-MISREC-CANCEL` 통과 |
| `GES-04` | 21개 손 랜드마크 분류기 (`classifyHandGesture`) | 엄지 척·주먹·손바닥·검지 각 20회(노이즈 포함) 입력 | 4종 제스처 모두 20/20 정확 분류, 오분류 0건 | 통과 | `gesture.test.ts` L65-108 통과 |
| `GES-05` | 실제 웹캠 + 카메라 동의 완료 상태 | MediaPipe `HandLandmarker`로 실제 손 제스처(엄지 척 2초, 주먹, 손바닥, 검지) 수행 | 영상·좌표 미전송/미저장 상태에서 계획 카드 승인·거절·취소·다음 UI 정상 동작 | 미실행 | 물리 웹캠 및 실브라우저 런타임 부재 |

---

### 7. 얼굴 감지 (60초 후 가림, 복귀 시 해제)

| ID | 사전 조건 | 입력 | 기대 결과 | 결과 | 비고 (실측 근거) |
| :--- | :--- | :--- | :--- | :---: | :--- |
| `FACE-01` | 얼굴 존재 상태 기계 `present` | 얼굴 미감지 59.999초 유지 후 얼굴 재감지 → 다시 미감지 30초 경과 | 59.999초까지 `isMasked: false`, `allowVoiceOutput: true`; 재감지 시 타이머 0초 초기화되어 30초 경과 시에도 미가림 | 통과 | `face_presence.test.ts` L8-43 통과 |
| `FACE-02` | 얼굴 존재 상태 기계 `present` | 얼굴 미감지 60초(`60,000ms`) 도달 및 65초 지속 | 60초 시점 `state: 'away_masked'`, `isMasked: true`, `allowVoiceOutput: false`, `justMasked: true`; 이후 가림 유지 | 통과 | `face_presence.test.ts` L45-68 통과 |
| `FACE-03` | `away_masked` (화면 가림 중) | 얼굴 재감지(`tick(true, t1)`) → 다음 프레임(`tick(true, t2)`) | `returned`(`isMasked: false`, `justReturned: true`) → `present` 자동 해제 완료 | 통과 | `face_presence.test.ts` L69-81 통과 |
| `FACE-04` | 실제 웹캠 + 카메라 동의 + 자리 비움 감지 켜짐 | 화면 앞에서 60초 이탈 후 복귀 | `AwayMaskOverlay` 표시·블러·진행 중 음성 중지 후 복귀 시 오버레이 자동 해제 | 미실행 | 물리 웹캠 및 실브라우저 런타임 부재 (`App.tsx` L231-255·651-695·744-747 연동 코드는 확인) |

---

### 8. 실시간 SSE (두 창 반영 3초 이내, 다른 계정 이벤트 미수신)

| ID | 사전 조건 | 입력 | 기대 결과 | 결과 | 비고 (실측 근거) |
| :--- | :--- | :--- | :--- | :---: | :--- |
| `SSE-01` | 동일 계정 A로 두 창(`streamA1`, `streamA2`) `/api/stream` 연결 | 창 1에서 `POST /api/tasks` 또는 `POST /api/memos` 생성 | 창 2에 `data.changed` 이벤트가 3초 이내 수신되고 `retry: 3000` 포함 | 통과 | `sse.test.ts` L176-194 및 QA 프로브 `SSE-LATENCY-AND-ISOLATION` 실측 지연 **31ms** (< 3,000ms) |
| `SSE-02` | 동일 계정 A로 두 창 연결 | 창 1에서 명령 해석(`interpret`) 후 승인 실행(`execute`) | 창 2에 `plan.created`(`awaiting_approval`) → `plan.updated`(`completed`) 3초 이내 순차 수신 | 통과 | `sse.test.ts` L196-231 통과 |
| `SSE-03` | 계정 A 2창 + 계정 B 1창(`/api/stream`) 동시 연결 | 계정 A에서 할 일·메모 생성, 명령 해석, 계획 승인 실행 | 계정 B 스트림(`streamB`)에 수신된 이벤트 **0건** | 통과 | `sse.test.ts` L233-235 및 QA 프로브 `SSE-LATENCY-AND-ISOLATION` 통과 |
| `SSE-04` | 동일 계정 A 두 창에 승인 대기 계획 카드 표시됨 | 창 1에서 계획 카드 "취소"(손바닥/취소 버튼) 수행 | 창 2의 계획 카드도 3초 이내 취소 상태로 동기화 | 실패 | `App.tsx` L357-370 `handleCancelPlan`이 로컬 state만 비우고 서버 API/SSE `plan.updated`를 발행하지 않아 타 창에 미반영 |

---

### 9. 실패 경로 (날씨 타임아웃, DB 연결 실패 메시지, 토큰 만료)

| ID | 사전 조건 | 입력 | 기대 결과 | 결과 | 비고 (실측 근거) |
| :--- | :--- | :--- | :--- | :---: | :--- |
| `FAIL-01` | `로그인됨`, Open-Meteo 응답 지연(타임아웃) 모의 | `GET /api/weather?city=Jeju` / `Busan` 호출 후 `POST /api/tasks` 호출 | 날씨 `503 WEATHER_UNAVAILABLE` + `"날씨 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요."`; 앱 미중단 및 할 일 생성 `201` 정상 | 통과 | `weather.test.ts` L207-222 및 QA 프로브 `FAIL-WEATHER-TIMEOUT` (141ms 타임아웃 503) 통과 (기본 타임아웃 `5000ms`) |
| `FAIL-02` | `DATABASE_URL` 환경 변수 미설정 | `GET /api/health`, `GET /api/tasks`, `POST /api/auth/login` 호출 | `/api/health` `db: "not_configured"`, 보호·인증 API `503 DB_UNAVAILABLE` + `"데이터베이스 연결 설정이 필요합니다."` | 통과 | QA 프로브 `FAIL-DB-NOT-CONFIGURED` 통과 |
| `FAIL-03` | DB 쿼리가 `ECONNREFUSED` (+ 접속 문자열 포함 오류) 발생 | `GET /api/health`, `GET /api/tasks` 호출 | `/api/health` `db: "unavailable"`, API 오류 응답에 `DATABASE_URL`/스택 비노출 및 한국어 존댓말 안내 | 통과 | QA 프로브 `FAIL-DB-CONN-REFUSED`: `500 INTERNAL_ERROR`, `"요청 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요."` (민감 정보 미노출 확인; 단 `503 DB_UNAVAILABLE` 대신 `500` 반환) |
| `FAIL-04` | 만료된 JWT 쿠키(`expiresIn: -10`) 보유 | `/api/auth/me`, 5종 데이터 리소스, `/api/stream` 호출 | 모두 `401 SESSION_EXPIRED` + `"인증이 만료되었습니다. 다시 로그인해 주세요."` | 통과 | `auth.test.ts` L184-195, `isolation.test.ts` L134-140, `sse.test.ts` L155-164 통과 |
| `FAIL-05` | 만료된 JWT 쿠키 보유 | ① `POST /api/auth/logout` 호출 ② UI `TimelinePanel`·거절 버튼에서 `401 SESSION_EXPIRED` 수신 | ① 만료 쿠키 정리 후 비로그인 복귀 ② UI가 `session_expired` 상태로 전환 | 실패 | ① QA 프로브 `AUTH-EXPIRED-LOGOUT`: `401` 반환 및 쿠키 미정리 ② `TimelinePanel.tsx` L125-132·166-172 및 `App.tsx` L449-455에 401→`session_expired` 전환 처리 누락 |

---

### 10. 새로 고침 · 재로그인 후 데이터 유지

| ID | 사전 조건 | 입력 | 기대 결과 | 결과 | 비고 (실측 근거) |
| :--- | :--- | :--- | :--- | :---: | :--- |
| `PERSIST-01` | `로그인됨`, 할 일·메모(500자 포함)·일정·결정 일지·실행 로그 생성 완료 | 새로 고침 시뮬레이션 (`GET /api/auth/me` + 5종 목록 API 재조회) | 세션 유지(`200`) 및 생성한 5종 데이터 모두 DB에서 동일하게 조회 | 통과 | `interpret_crud.test.ts` L185-250 및 QA 프로브 `PERSIST-REFRESH-RELOGIN` 통과 |
| `PERSIST-02` | `PERSIST-01` 데이터 생성 완료 | `POST /api/auth/logout` 후 동일 계정으로 `POST /api/auth/login` 재로그인 → 5종 데이터 및 `GET /api/decisions/kpt-draft` 조회 | 재로그인 성공(`200`) 및 기존 5종 데이터·주간 KPT 초안 근거 기록 모두 유지 | 통과 | QA 프로브 `PERSIST-REFRESH-RELOGIN` 통과 (`tasks=2, memos=2, events=1, decisions=1, logs=2, kpt_sources=3`) |
| `PERSIST-03` | 브라우저에서 로그인 후 데이터 생성 및 새로 고침 / 재로그인 | 실제 브라우저 `F5` 새로 고침 및 로그아웃→재로그인 E2E 확인 | `TimelinePanel` 5개 탭 데이터 유지 확인 (참고: `activePlan`·`messages`는 `App.tsx` 로컬 state이며 `GET /api/plans` 미존재로 새로 고침 시 UI에서 초기화됨) | 미실행 | 브라우저 E2E 미수행 (API·DB 레벨 영속성은 `PERSIST-01`, `PERSIST-02`로 검증 완료) |

---

## 4. 배포 후 확인

- **배포 주소**: `https://vivi-app-rxhk.onrender.com` (Render Web Service + Neon PostgreSQL)
- **확인 방식 및 한계**: 로컬 Chrome의 원격 디버깅(`chrome://inspect/#remote-debugging`)이 비활성 상태여서 브라우저 자동 제어 연결은 실패했습니다. 이에 따라 실제 배포된 HTTPS 서버에 직접 요청(쿠키·API·SSE 스트림·Neon DB)을 보내 P18 핵심 시나리오 1·3·4·8·10 및 배포 상태·날씨 API를 실측했고, 실패 항목과 브라우저 미접속 사실을 그대로 기록했습니다.

| 시나리오 | 날짜 | 기기 | 브라우저 / 클라이언트 | 결과 | 실측 내용 (실패·특이사항 그대로 기록) |
| :--- | :---: | :--- | :--- | :---: | :--- |
| **시나리오 1** (상태 전이: 인증 · 명령 해석) | 2026-12-02 | Windows PC | Node.js v22 HTTPS 클라이언트 | **통과** | `POST /api/auth/signup` `201`(`HttpOnly`, `Secure` 쿠키 발급), 모호 명령 `"그거 해 줘"` → `clarifying` → 추가 답변 `"내일 오후 3시 치과 예약"` → `awaiting_approval`, 단순 조회 `"오늘 할 일 보여줘"` → `completed`, Won't `"구글 캘린더 연동해 줘"` → `403 UNSUPPORTED_COMMAND` 확인. *(특이사항: 1차 시험에서 `"배포확인 우유 사기"`처럼 `'확인'` 문자열이 포함된 생성 명령이 조회(`list_tasks`)로 오분류되는 규칙 파서 한계 관찰)* |
| **시나리오 3** (권한: 비로그인 401 / 타 계정 404) | 2026-12-02 | Windows PC | Node.js v22 HTTPS 클라이언트 | **통과** | 비로그인 5종(`/api/tasks`, `/api/memos`, `/api/events`, `/api/stream`, `/api/weather?city=Seoul`) 모두 `401`. 계정 B 목록 조회 `0건`, 계정 A의 할 일(`id=3`)에 대한 계정 B의 `GET`·`PATCH`·`DELETE` 모두 `404` 반환 |
| **시나리오 4** (승인: 미승인 0회 / 거절 후 불변 / 승인 후 1회) | 2026-12-02 | Windows PC | Node.js v22 HTTPS 클라이언트 | **통과** | 미승인(`approved: false`) 실행 `400`(실행 0회), 거절(`action: "reject"`) `200` 후 일정 `0건` 불변, 승인(`approved: true`) `200`으로 할 일 1건(`id=3`) 생성, 동일 `plan_id` 재실행 시도 `409` 차단 |
| **시나리오 8** (실시간 SSE: 두 창 3초 이내 / 타 계정 미수신) | 2026-12-02 | Windows PC | Node.js v22 HTTPS 클라이언트 | **통과** | 계정 A의 2개 동시 `/api/stream` 연결 중 1번 창에서 할 일 생성 시 2번 창 수신 지연 **`401ms`**(< 3,000ms). 동시 연결된 계정 B 스트림 수신 이벤트 **`0건`** *(단, `DEF-07` 계획 카드 취소 동기화는 별도 미해소)* |
| **시나리오 10** (새로 고침 · 재로그인 후 데이터 유지) | 2026-12-02 | Windows PC | Node.js v22 HTTPS 클라이언트 | **통과** | 새로 고침 시뮬레이션(`/api/auth/me` `200`), 로그아웃(`200`), 재로그인(`200`) 후 실제 **Neon PostgreSQL**에서 생성한 할 일 2건·실행 로그 2건 모두 유지 확인 |
| **추가 확인 — 배포 기본 기동 및 정적 자산** | 2026-12-02 | Windows PC | Node.js v22 HTTPS 클라이언트 | **통과** | `GET /` `200`(`#root` HTML), `GET /api/health` `200`(`db: "connected"`), `/mediapipe/wasm/vision_wasm_internal.wasm` `200`(`application/wasm`), `/models/hand_landmarker.task` `200` |
| **추가 확인 — 배포 환경 날씨 API** (`GET /api/weather?city=Seoul`) | 2026-12-02 | Windows PC | Node.js v22 HTTPS 클라이언트 | **실패** | 2회 연속 실행 모두 약 `963~1129ms` 만에 **`503 WEATHER_UNAVAILABLE`**(`"날씨 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요."`) 반환. 타임아웃(5초) 이전 빠른 실패로 보아 Render 무료 공용 아웃바운드 IP에서 Open-Meteo 요청이 차단/레이트리밋(예: `429`)되는 것으로 추정 |
| **추가 확인 — Chrome 브라우저 UI 자동 접속** | 2026-12-02 | Windows PC | Google Chrome (`chrome_devtools`) | **실패** | `DevToolsActivePort` 미발견(원격 디버깅 비활성)으로 자동 브라우저 접속 실패. 화면 렌더링·카메라·음성 UI 동작은 사용자 Chrome에서 직접 확인 필요 |
