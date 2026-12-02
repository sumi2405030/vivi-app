import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { after, before, test } from 'node:test';
import jwt from 'jsonwebtoken';
import { newDb } from 'pg-mem';
import { createApp } from '../server/app.js';
import type { QueryExecutor } from '../server/db/index.js';

let baseUrl = '';
let closeServer: () => Promise<void>;
let queryExecutor: QueryExecutor;
let ephemeralSecret = '';

function extractCookiePair(res: Response): string {
  const target = res.headers.getSetCookie().find((item) => item.startsWith('vivi_token='));
  assert.ok(target, 'vivi_token 쿠키가 필요합니다.');
  return target.split(';')[0];
}

async function signupUser(email: string, password: string): Promise<{ cookie: string; userId: number }> {
  const res = await fetch(`${baseUrl}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 201);
  const body = (await res.json()) as { user: { id: number } };
  return { cookie: extractCookiePair(res), userId: body.user.id };
}

before(async () => {
  ephemeralSecret = crypto.randomBytes(32).toString('hex');
  process.env.JWT_SECRET = ephemeralSecret;

  const mem = newDb();
  const pgAdapter = mem.adapters.createPg();
  const pool = new pgAdapter.Pool();

  const schemaSql = await readFile(path.resolve('server/db/schema.sql'), 'utf-8');
  await pool.query(schemaSql);

  queryExecutor = {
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
});

after(async () => {
  if (closeServer) {
    await closeServer();
  }
  delete process.env.JWT_SECRET;
});

test('비로그인 및 만료 세션 요청은 5개 데이터 리소스에서 모두 401 반환', async () => {
  const resources = [
    {
      path: '/api/tasks',
      createBody: { title: '할 일' },
      patchBody: { completed: true },
    },
    {
      path: '/api/memos',
      createBody: { content: '메모' },
      patchBody: { content: '수정' },
    },
    {
      path: '/api/events',
      createBody: {
        title: '일정',
        start_at: '2026-12-03T10:00:00+09:00',
        end_at: '2026-12-03T11:00:00+09:00',
      },
      patchBody: { title: '수정 일정' },
    },
    {
      path: '/api/decisions',
      createBody: { title: '결정', outcome: 'approved' },
      patchBody: { outcome: 'rejected' },
    },
    {
      path: '/api/logs',
      createBody: { intent: 'create_task', status: 'completed', summary: '완료' },
      patchBody: { summary: '수정' },
    },
  ];

  const expiredToken = jwt.sign({ sub: '1', email: 'test1@example.com' }, ephemeralSecret, {
    expiresIn: -10,
  });

  for (const resSpec of resources) {
    const anonList = await fetch(`${baseUrl}${resSpec.path}`);
    assert.equal(anonList.status, 401, `${resSpec.path} 비로그인 GET 목록 401`);

    const anonGet = await fetch(`${baseUrl}${resSpec.path}/1`);
    assert.equal(anonGet.status, 401, `${resSpec.path} 비로그인 GET :id 401`);

    const anonPost = await fetch(`${baseUrl}${resSpec.path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(resSpec.createBody),
    });
    assert.equal(anonPost.status, 401, `${resSpec.path} 비로그인 POST 401`);

    const anonPatch = await fetch(`${baseUrl}${resSpec.path}/1`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(resSpec.patchBody),
    });
    assert.equal(anonPatch.status, 401, `${resSpec.path} 비로그인 PATCH 401`);

    const anonDelete = await fetch(`${baseUrl}${resSpec.path}/1`, { method: 'DELETE' });
    assert.equal(anonDelete.status, 401, `${resSpec.path} 비로그인 DELETE 401`);

    const expiredGet = await fetch(`${baseUrl}${resSpec.path}`, {
      headers: { Cookie: `vivi_token=${expiredToken}` },
    });
    assert.equal(expiredGet.status, 401, `${resSpec.path} 만료 JWT GET 401`);
    const expiredBody = (await expiredGet.json()) as { error: { code: string } };
    assert.equal(expiredBody.error.code, 'SESSION_EXPIRED');
  }
});

test('계정 A의 자원을 계정 B가 GET · PATCH · DELETE 접근 시 모두 404 반환', async () => {
  const userA = await signupUser('usera@example.com', 'pass1234');
  const userB = await signupUser('userb@example.com', 'pass1234');

  await queryExecutor.query(
    `INSERT INTO plans (id, user_id, intent, slots, steps, requires_approval, risk_level, status)
     VALUES ($1, $2, 'create_task', '{}'::jsonb, '[]'::jsonb, true, 'low', 'completed')`,
    ['plan_user_a_1', userA.userId],
  );

  const cases = [
    {
      name: 'tasks',
      path: '/api/tasks',
      createBody: { title: 'A의 할 일', due_date: '2026-12-03' },
      patchBody: { title: 'B가 수정 시도', completed: true },
    },
    {
      name: 'memos',
      path: '/api/memos',
      createBody: { title: 'A의 메모', content: '비밀 메모 내용' },
      patchBody: { content: 'B가 수정 시도' },
    },
    {
      name: 'events',
      path: '/api/events',
      createBody: {
        title: 'A의 일정',
        start_at: '2026-12-03T10:00:00+09:00',
        end_at: '2026-12-03T11:00:00+09:00',
        description: 'A 전용 일정',
      },
      patchBody: { title: 'B가 일정 변경 시도' },
    },
    {
      name: 'decisions',
      path: '/api/decisions',
      createBody: {
        plan_id: 'plan_user_a_1',
        title: 'A의 결정',
        outcome: 'approved',
        reason: '승인',
      },
      patchBody: { outcome: 'rejected', reason: 'B가 변조 시도' },
    },
    {
      name: 'logs',
      path: '/api/logs',
      createBody: {
        plan_id: 'plan_user_a_1',
        intent: 'create_task',
        status: 'completed',
        summary: 'A의 실행 로그',
      },
      patchBody: { summary: 'B가 로그 수정 시도' },
    },
  ];

  for (const c of cases) {
    // 1. 계정 A가 생성
    const createRes = await fetch(`${baseUrl}${c.path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: userA.cookie,
      },
      body: JSON.stringify(c.createBody),
    });
    assert.equal(createRes.status, 201, `${c.name} A 생성 201`);
    const created = (await createRes.json()) as { item: { id: number } };
    const idA = created.item.id;

    // 2. 계정 B 목록 조회 -> 빈 배열 (A 데이터 비노출)
    const listBRes = await fetch(`${baseUrl}${c.path}`, {
      headers: { Cookie: userB.cookie },
    });
    assert.equal(listBRes.status, 200);
    const listB = (await listBRes.json()) as { items: unknown[] };
    assert.equal(listB.items.length, 0, `${c.name} B 목록에 A 자원 미노출`);

    // 3. 계정 B가 A의 ID로 GET -> 404
    const getBRes = await fetch(`${baseUrl}${c.path}/${idA}`, {
      headers: { Cookie: userB.cookie },
    });
    assert.equal(getBRes.status, 404, `${c.name} B GET /:id 404`);

    // 4. 계정 B가 A의 ID로 PATCH -> 404
    const patchBRes = await fetch(`${baseUrl}${c.path}/${idA}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: userB.cookie,
      },
      body: JSON.stringify(c.patchBody),
    });
    assert.equal(patchBRes.status, 404, `${c.name} B PATCH /:id 404`);

    // 5. 계정 B가 A의 ID로 DELETE -> 404
    const deleteBRes = await fetch(`${baseUrl}${c.path}/${idA}`, {
      method: 'DELETE',
      headers: { Cookie: userB.cookie },
    });
    assert.equal(deleteBRes.status, 404, `${c.name} B DELETE /:id 404`);

    // 6. 계정 A 본인 접근 확인 (GET · PATCH · DELETE 모두 200)
    const getARes = await fetch(`${baseUrl}${c.path}/${idA}`, {
      headers: { Cookie: userA.cookie },
    });
    assert.equal(getARes.status, 200, `${c.name} A 본인 GET 200`);

    const patchARes = await fetch(`${baseUrl}${c.path}/${idA}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: userA.cookie,
      },
      body: JSON.stringify(c.patchBody),
    });
    assert.equal(patchARes.status, 200, `${c.name} A 본인 PATCH 200`);

    const deleteARes = await fetch(`${baseUrl}${c.path}/${idA}`, {
      method: 'DELETE',
      headers: { Cookie: userA.cookie },
    });
    assert.equal(deleteARes.status, 200, `${c.name} A 본인 DELETE 200`);
  }

  // 7. 계정 B가 계정 A의 plan_id를 참조해 decisions / logs 생성 시도 -> 404
  const crossPlanDecision = await fetch(`${baseUrl}/api/decisions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: userB.cookie,
    },
    body: JSON.stringify({
      plan_id: 'plan_user_a_1',
      title: '타인 계획 참조 시도',
      outcome: 'approved',
    }),
  });
  assert.equal(crossPlanDecision.status, 404);

  const crossPlanLog = await fetch(`${baseUrl}/api/logs`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: userB.cookie,
    },
    body: JSON.stringify({
      plan_id: 'plan_user_a_1',
      intent: 'create_task',
      status: 'completed',
      summary: '타인 계획 참조 시도',
    }),
  });
  assert.equal(crossPlanLog.status, 404);
});
