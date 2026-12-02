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
let queryExecutor: QueryExecutor;

function extractCookiePair(res: Response): string {
  const target = res.headers.getSetCookie().find((item) => item.startsWith('vivi_token='));
  assert.ok(target, 'vivi_token 쿠키가 필요합니다.');
  return target.split(';')[0];
}

async function signupUser(email: string, password: string): Promise<string> {
  const res = await fetch(`${baseUrl}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 201);
  return extractCookiePair(res);
}

async function interpret(cookie: string, text: string) {
  const res = await fetch(`${baseUrl}/api/assistant/interpret`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ text }),
  });
  assert.equal(res.status, 200);
  return (await res.json()) as {
    plan: {
      id: string;
      intent: string;
      requires_approval: boolean;
      status: string;
    };
  };
}

before(async () => {
  process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');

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

test('승인 없이 DB 불변, 거절 후 데이터 불변+거절 로그, 승인 실행 후 로그 및 변경 명령, 타인 Plan 404', async () => {
  const cookieA = await signupUser('execa@example.com', 'pass1234');
  const cookieB = await signupUser('execb@example.com', 'pass1234');

  // 1. 할 일 생성 계획
  const taskPlanRes = await interpret(cookieA, '우유 사기');
  assert.equal(taskPlanRes.plan.requires_approval, true);
  assert.equal(taskPlanRes.plan.status, 'awaiting_approval');

  const beforeTasks = await queryExecutor.query('SELECT * FROM tasks');
  const beforeLogs = await queryExecutor.query('SELECT * FROM action_logs');
  assert.equal(beforeTasks.rows.length, 0);
  assert.equal(beforeLogs.rows.length, 0);

  // 2. 승인 없이 execute 호출 -> 400 APPROVAL_REQUIRED & DB 불변
  const unapproved1 = await fetch(`${baseUrl}/api/assistant/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookieA },
    body: JSON.stringify({ plan_id: taskPlanRes.plan.id }),
  });
  assert.equal(unapproved1.status, 400);

  const unapproved2 = await fetch(`${baseUrl}/api/assistant/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookieA },
    body: JSON.stringify({ plan_id: taskPlanRes.plan.id, approved: false }),
  });
  assert.equal(unapproved2.status, 400);

  const afterUnapprovedTasks = await queryExecutor.query('SELECT * FROM tasks');
  const afterUnapprovedLogs = await queryExecutor.query('SELECT * FROM action_logs');
  assert.equal(afterUnapprovedTasks.rows.length, 0);
  assert.equal(afterUnapprovedLogs.rows.length, 0);

  // 3. 다른 사용자(계정 B)가 계정 A의 Plan ID로 execute -> 404 & DB 불변
  const crossExec = await fetch(`${baseUrl}/api/assistant/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookieB },
    body: JSON.stringify({ plan_id: taskPlanRes.plan.id, approved: true }),
  });
  assert.equal(crossExec.status, 404);

  const crossReject = await fetch(`${baseUrl}/api/assistant/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookieB },
    body: JSON.stringify({ plan_id: taskPlanRes.plan.id, approved: false, action: 'reject' }),
  });
  assert.equal(crossReject.status, 404);
  assert.equal((await queryExecutor.query('SELECT * FROM tasks')).rows.length, 0);

  // 4. 거절 -> 실행 없이 거절 로그만 남고 데이터 불변
  const eventPlanToReject = await interpret(cookieA, '내일 오후 3시 치과 예약');
  assert.equal(eventPlanToReject.plan.requires_approval, true);

  const rejectRes = await fetch(`${baseUrl}/api/assistant/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookieA },
    body: JSON.stringify({
      plan_id: eventPlanToReject.plan.id,
      approved: false,
      action: 'reject',
    }),
  });
  assert.equal(rejectRes.status, 200);
  const rejectBody = (await rejectRes.json()) as { plan: { status: string }; result: unknown };
  assert.equal(rejectBody.plan.status, 'rejected');
  assert.equal(rejectBody.result, null);

  assert.equal((await queryExecutor.query('SELECT * FROM events')).rows.length, 0);
  const logsAfterReject = await fetch(`${baseUrl}/api/logs`, { headers: { Cookie: cookieA } });
  const rejectLogsData = (await logsAfterReject.json()) as {
    items: Array<{ status: string; intent: string; summary: string }>;
  };
  assert.equal(rejectLogsData.items.length, 1);
  assert.equal(rejectLogsData.items[0].status, 'rejected');

  // 5. 승인 실행 -> 할 일 생성 + 실행 로그 생성 + 중복 실행 방지(409)
  const execTaskRes = await fetch(`${baseUrl}/api/assistant/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookieA },
    body: JSON.stringify({ plan_id: taskPlanRes.plan.id, approved: true }),
  });
  assert.equal(execTaskRes.status, 200);
  const execTaskBody = (await execTaskRes.json()) as {
    plan: { status: string };
    result: { resource: string; item_id: number };
  };
  assert.equal(execTaskBody.plan.status, 'completed');
  assert.equal(execTaskBody.result.resource, 'tasks');

  const reExecRes = await fetch(`${baseUrl}/api/assistant/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookieA },
    body: JSON.stringify({ plan_id: taskPlanRes.plan.id, approved: true }),
  });
  assert.equal(reExecRes.status, 409);

  // 6. 변경 명령(할 일 완료) -> requires_approval = true & 승인 후 DB 반영 + 로그 기록
  const completePlan = await interpret(cookieA, '우유 사기 완료해 줘');
  assert.equal(completePlan.plan.intent, 'complete_task');
  assert.equal(completePlan.plan.requires_approval, true);

  const execCompleteRes = await fetch(`${baseUrl}/api/assistant/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookieA },
    body: JSON.stringify({ plan_id: completePlan.plan.id, approved: true }),
  });
  assert.equal(execCompleteRes.status, 200);

  const tasksRes = await fetch(`${baseUrl}/api/tasks`, { headers: { Cookie: cookieA } });
  const tasksData = (await tasksRes.json()) as {
    items: Array<{ title: string; completed: boolean }>;
  };
  assert.equal(tasksData.items[0].title, '우유 사기');
  assert.equal(tasksData.items[0].completed, true);

  // 7. 조회 Plan(requires_approval: false)은 execute 불가 (409)
  const readPlan = await interpret(cookieA, '오늘 할 일 보여줘');
  assert.equal(readPlan.plan.requires_approval, false);
  const readExec = await fetch(`${baseUrl}/api/assistant/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookieA },
    body: JSON.stringify({ plan_id: readPlan.plan.id, approved: true }),
  });
  assert.equal(readExec.status, 409);
});
