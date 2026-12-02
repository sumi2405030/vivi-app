import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { newDb } from 'pg-mem';
import { createApp } from '../server/app.js';
import type { QueryExecutor } from '../server/db/index.js';

let baseUrl = '';
let closeServer: () => Promise<void>;
let sessionCookie = '';

function extractCookiePair(res: Response): string {
  const target = res.headers.getSetCookie().find((item) => item.startsWith('vivi_token='));
  assert.ok(target, 'vivi_token 쿠키가 필요합니다.');
  return target.split(';')[0];
}

before(async () => {
  process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');

  const mem = newDb();
  const pgAdapter = mem.adapters.createPg();
  const pool = new pgAdapter.Pool();

  const schemaSql = await readFile(path.resolve('server/db/schema.sql'), 'utf-8');
  await pool.query(schemaSql);

  const queryExecutor: QueryExecutor = {
    query: (text, params) => pool.query(text, params),
  };

  const app = createApp({
    db: queryExecutor,
    checkHealth: async () => 'connected',
  });

  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  const address = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;
  closeServer = () =>
    new Promise((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });

  const signupRes = await fetch(`${baseUrl}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'test1@example.com', password: 'password123' }),
  });
  assert.equal(signupRes.status, 201);
  sessionCookie = extractCookiePair(signupRes);
});

after(async () => {
  if (closeServer) {
    await closeServer();
  }
  delete process.env.JWT_SECRET;
});

async function postInterpret(text: string, contextPlanId?: string) {
  return fetch(`${baseUrl}/api/assistant/interpret`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: sessionCookie,
    },
    body: JSON.stringify({ text, ...(contextPlanId ? { context_plan_id: contextPlanId } : {}) }),
  });
}

test('규칙 기반 interpret: 일정 · 할 일 · 메모 · 날씨 · 변경 · 모호(질문) · 빈 입력', async () => {
  // 1. 일정
  const eventRes = await postInterpret('내일 오후 3시 치과 예약');
  assert.equal(eventRes.status, 200);
  const eventBody = (await eventRes.json()) as {
    plan: {
      intent: string;
      requires_approval: boolean;
      status: string;
      slots: { title: string; start_at: string; end_at: string };
    };
  };
  assert.equal(eventBody.plan.intent, 'create_event');
  assert.equal(eventBody.plan.requires_approval, true);
  assert.equal(eventBody.plan.status, 'awaiting_approval');
  assert.equal(eventBody.plan.slots.title, '치과 예약');
  assert.match(eventBody.plan.slots.start_at, /T15:00:00\+09:00$/);

  // 2. 할 일
  const taskRes = await postInterpret('우유 사기');
  assert.equal(taskRes.status, 200);
  const taskBody = (await taskRes.json()) as {
    plan: { intent: string; requires_approval: boolean; status: string; slots: { title: string } };
  };
  assert.equal(taskBody.plan.intent, 'create_task');
  assert.equal(taskBody.plan.requires_approval, true);
  assert.equal(taskBody.plan.status, 'awaiting_approval');
  assert.equal(taskBody.plan.slots.title, '우유 사기');

  // 3. 메모
  const memoRes = await postInterpret('메모: 회의 자료 정리');
  assert.equal(memoRes.status, 200);
  const memoBody = (await memoRes.json()) as {
    plan: {
      intent: string;
      requires_approval: boolean;
      status: string;
      slots: { content: string };
    };
  };
  assert.equal(memoBody.plan.intent, 'create_memo');
  assert.equal(memoBody.plan.requires_approval, true);
  assert.equal(memoBody.plan.status, 'awaiting_approval');
  assert.equal(memoBody.plan.slots.content, '회의 자료 정리');

  // 4. 모호한 명령 -> 질문 Plan + context_plan_id 후속 답변
  const vagueRes = await postInterpret('그거 해 줘');
  assert.equal(vagueRes.status, 200);
  const vagueBody = (await vagueRes.json()) as {
    plan: { id: string; intent: string; requires_approval: boolean; status: string };
    question?: string;
  };
  assert.equal(vagueBody.plan.intent, 'clarify');
  assert.equal(vagueBody.plan.requires_approval, false);
  assert.equal(vagueBody.plan.status, 'clarifying');
  assert.ok(vagueBody.question && vagueBody.question.length > 0);

  const followUpRes = await postInterpret('내일 오후 3시 치과 예약', vagueBody.plan.id);
  assert.equal(followUpRes.status, 200);
  const followUpBody = (await followUpRes.json()) as { plan: { intent: string } };
  assert.equal(followUpBody.plan.intent, 'create_event');

  // 5. 날씨(단순 조회), 할 일 조회("오늘 할 일 보여줘") 및 변경 명령
  const listTasksRes = await postInterpret('오늘 할 일 보여줘');
  assert.equal(listTasksRes.status, 200);
  const listTasksBody = (await listTasksRes.json()) as {
    plan: { intent: string; requires_approval: boolean; status: string };
  };
  assert.equal(listTasksBody.plan.intent, 'list_tasks');
  assert.equal(listTasksBody.plan.requires_approval, false);
  assert.equal(listTasksBody.plan.status, 'completed');

  const weatherRes = await postInterpret('오늘 서울 날씨 알려 줘');
  assert.equal(weatherRes.status, 200);
  const weatherBody = (await weatherRes.json()) as {
    plan: { intent: string; requires_approval: boolean; status: string; slots: { city: string } };
  };
  assert.equal(weatherBody.plan.intent, 'get_weather');
  assert.equal(weatherBody.plan.requires_approval, false);
  assert.equal(weatherBody.plan.status, 'completed');
  assert.equal(weatherBody.plan.slots.city, 'Seoul');

  const modifyRes = await postInterpret('치과 예약 일정 삭제해 줘');
  assert.equal(modifyRes.status, 200);
  const modifyBody = (await modifyRes.json()) as {
    plan: { intent: string; requires_approval: boolean; risk_level: string; status: string };
  };
  assert.equal(modifyBody.plan.intent, 'delete_event');
  assert.equal(modifyBody.plan.requires_approval, true);
  assert.equal(modifyBody.plan.risk_level, 'high');
  assert.equal(modifyBody.plan.status, 'awaiting_approval');

  // 6. 빈 입력 -> 400 INVALID_INPUT
  const emptyRes = await postInterpret('   ');
  assert.equal(emptyRes.status, 400);
  const emptyBody = (await emptyRes.json()) as { error: { code: string } };
  assert.equal(emptyBody.error.code, 'INVALID_INPUT');

  // 7. 미승인 실행 시도는 400 APPROVAL_REQUIRED
  const execRes = await fetch(`${baseUrl}/api/assistant/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
    body: JSON.stringify({ plan_id: eventBody.plan.intent, approved: false }),
  });
  assert.equal(execRes.status, 400);
});

test('메모 500자 통과 / 501자 400 및 할 일·메모·일정 CRUD 새로고침 유지', async () => {
  const text500 = '가'.repeat(500);
  const text501 = '가'.repeat(501);

  // 메모 500자 통과
  const memoOk = await fetch(`${baseUrl}/api/memos`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
    body: JSON.stringify({ title: '경계 테스트', content: text500 }),
  });
  assert.equal(memoOk.status, 201);
  const memoOkBody = (await memoOk.json()) as { item: { id: number; content: string } };
  assert.equal(memoOkBody.item.content.length, 500);

  // 메모 501자 400 (생성 & 수정 모두)
  const memoOverCreate = await fetch(`${baseUrl}/api/memos`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
    body: JSON.stringify({ content: text501 }),
  });
  assert.equal(memoOverCreate.status, 400);

  const memoOverPatch = await fetch(`${baseUrl}/api/memos/${memoOkBody.item.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
    body: JSON.stringify({ content: text501 }),
  });
  assert.equal(memoOverPatch.status, 400);

  // 할 일 · 일정 추가
  const taskCreate = await fetch(`${baseUrl}/api/tasks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
    body: JSON.stringify({ title: '우유 사기', due_date: '2026-12-03' }),
  });
  assert.equal(taskCreate.status, 201);

  const eventCreate = await fetch(`${baseUrl}/api/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
    body: JSON.stringify({
      title: '치과 예약',
      start_at: '2026-12-03T15:00:00+09:00',
      end_at: '2026-12-03T16:00:00+09:00',
    }),
  });
  assert.equal(eventCreate.status, 201);

  // 새로 고침 후 목록 조회 유지 확인
  const [tasksRes, memosRes, eventsRes] = await Promise.all([
    fetch(`${baseUrl}/api/tasks`, { headers: { Cookie: sessionCookie } }),
    fetch(`${baseUrl}/api/memos`, { headers: { Cookie: sessionCookie } }),
    fetch(`${baseUrl}/api/events`, { headers: { Cookie: sessionCookie } }),
  ]);

  assert.equal(tasksRes.status, 200);
  assert.equal(memosRes.status, 200);
  assert.equal(eventsRes.status, 200);

  const tasksData = (await tasksRes.json()) as { items: Array<{ title: string }> };
  const memosData = (await memosRes.json()) as { items: Array<{ content: string }> };
  const eventsData = (await eventsRes.json()) as { items: Array<{ title: string }> };

  assert.equal(tasksData.items.some((t) => t.title === '우유 사기'), true);
  assert.equal(memosData.items.some((m) => m.content.length === 500), true);
  assert.equal(eventsData.items.some((e) => e.title === '치과 예약'), true);
});
