import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { newDb } from 'pg-mem';
import { createApp } from '../server/app.js';
import type { QueryExecutor } from '../server/db/index.js';
import { buildRuleBasedKptDraft, SEVEN_DAYS_MS } from '../server/utils/kptDraft.js';

let baseUrl = '';
let closeServer: () => Promise<void>;
let queryExecutor: QueryExecutor;

function extractCookiePair(res: Response): string {
  const target = res.headers.getSetCookie().find((item) => item.startsWith('vivi_token='));
  assert.ok(target, 'vivi_token 쿠키가 필요합니다.');
  return target.split(';')[0];
}

async function signupUser(
  email: string,
  password: string,
): Promise<{ cookie: string; userId: number }> {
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

test('결정 일지 CRUD, 제목 빈칸 불가(400), 타인 결정 일지 404 격리', async () => {
  const userA = await signupUser('decision_a@example.com', 'pass1234');
  const userB = await signupUser('decision_b@example.com', 'pass1234');

  // 1. 제목 빈칸 불가 검증 (POST)
  for (const blankTitle of ['', '   ', '\t']) {
    const emptyRes = await fetch(`${baseUrl}/api/decisions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: userA.cookie,
      },
      body: JSON.stringify({
        title: blankTitle,
        outcome: 'approved',
        reason: '빈 제목 차단 테스트',
      }),
    });
    assert.equal(emptyRes.status, 400);
    const errBody = (await emptyRes.json()) as { error: { code: string } };
    assert.equal(errBody.error.code, 'INVALID_INPUT');
  }

  // 2. 정상 생성 (제목 · 결정 내용 · 이유 · 작성일)
  const createRes = await fetch(`${baseUrl}/api/decisions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: userA.cookie,
    },
    body: JSON.stringify({
      title: '주간 보고 일정 확정',
      outcome: 'approved',
      reason: '오전 집중 시간 확보를 위해 확정함',
    }),
  });
  assert.equal(createRes.status, 201);
  const created = (await createRes.json()) as {
    item: {
      id: number;
      title: string;
      outcome: string;
      reason: string | null;
      created_at: string;
    };
  };
  assert.equal(created.item.title, '주간 보고 일정 확정');
  assert.equal(created.item.outcome, 'approved');
  assert.equal(created.item.reason, '오전 집중 시간 확보를 위해 확정함');
  assert.ok(created.item.created_at);

  // 3. 다른 계정(B)이 A의 결정 일지 접근 시 목록 0건 + GET/PATCH/DELETE 모두 404
  const listB = await fetch(`${baseUrl}/api/decisions`, {
    headers: { Cookie: userB.cookie },
  });
  assert.equal(listB.status, 200);
  const listBJson = (await listB.json()) as { items: unknown[] };
  assert.equal(listBJson.items.length, 0);

  const getB = await fetch(`${baseUrl}/api/decisions/${created.item.id}`, {
    headers: { Cookie: userB.cookie },
  });
  assert.equal(getB.status, 404);

  const patchB = await fetch(`${baseUrl}/api/decisions/${created.item.id}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Cookie: userB.cookie,
    },
    body: JSON.stringify({ title: '타인 수정 시도' }),
  });
  assert.equal(patchB.status, 404);

  const delB = await fetch(`${baseUrl}/api/decisions/${created.item.id}`, {
    method: 'DELETE',
    headers: { Cookie: userB.cookie },
  });
  assert.equal(delB.status, 404);

  // 4. 수정 시에도 제목 빈칸 불가(400) -> 정상 수정(200) -> 삭제(200)
  const emptyPatch = await fetch(`${baseUrl}/api/decisions/${created.item.id}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Cookie: userA.cookie,
    },
    body: JSON.stringify({ title: '   ' }),
  });
  assert.equal(emptyPatch.status, 400);

  const okPatch = await fetch(`${baseUrl}/api/decisions/${created.item.id}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Cookie: userA.cookie,
    },
    body: JSON.stringify({
      title: '주간 보고 일정 조정',
      outcome: 'cancelled',
      reason: '목표 재정렬로 취소',
    }),
  });
  assert.equal(okPatch.status, 200);
  const patched = (await okPatch.json()) as { item: { title: string; outcome: string } };
  assert.equal(patched.item.title, '주간 보고 일정 조정');
  assert.equal(patched.item.outcome, 'cancelled');

  const okDelete = await fetch(`${baseUrl}/api/decisions/${created.item.id}`, {
    method: 'DELETE',
    headers: { Cookie: userA.cookie },
  });
  assert.equal(okDelete.status, 200);
});

test('GET /api/decisions/kpt-draft: 8일 전 기록은 초안에 없고 최근 7일 본인 기록만 집계', async () => {
  const userA = await signupUser('kpt_a@example.com', 'pass1234');
  const userB = await signupUser('kpt_b@example.com', 'pass1234');

  const now = new Date();
  const eightDaysAgoIso = new Date(now.getTime() - 8 * 24 * 60 * 60 * 1000).toISOString();
  const threeDaysAgoIso = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000).toISOString();

  // 비로그인 요청은 401
  const anonDraft = await fetch(`${baseUrl}/api/decisions/kpt-draft`);
  assert.equal(anonDraft.status, 401);

  // User A에게 8일 전 기록만 넣었을 때 -> 7일 초안에는 0건이어야 함
  await queryExecutor.query(
    `INSERT INTO decisions (user_id, title, outcome, reason, created_at)
     VALUES ($1, $2, 'approved', $3, $4)`,
    [userA.userId, '8일 전 과거 결정', '8일 전 이력은 제외되어야 함', eightDaysAgoIso],
  );
  await queryExecutor.query(
    `INSERT INTO action_logs (user_id, intent, status, summary, created_at)
     VALUES ($1, 'create_task', 'completed', $2, $3)`,
    [userA.userId, '8일 전 과거 실행 로그', eightDaysAgoIso],
  );

  const oldOnlyRes = await fetch(`${baseUrl}/api/decisions/kpt-draft`, {
    headers: { Cookie: userA.cookie },
  });
  assert.equal(oldOnlyRes.status, 200);
  const oldOnlyDraft = (await oldOnlyRes.json()) as {
    source_count: number;
    keep: string[];
    problem: string[];
    try: string[];
    message: string;
  };
  assert.equal(oldOnlyDraft.source_count, 0);
  assert.deepEqual(oldOnlyDraft.keep, []);
  assert.deepEqual(oldOnlyDraft.problem, []);
  assert.deepEqual(oldOnlyDraft.try, []);
  assert.ok(!JSON.stringify(oldOnlyDraft).includes('8일 전 과거 결정'));

  // User A에게 3일 전(최근 7일 내) 기록 추가, User B에게도 최근 기록 추가
  await queryExecutor.query(
    `INSERT INTO decisions (user_id, title, outcome, reason, created_at)
     VALUES ($1, $2, 'approved', $3, $4), ($1, $5, 'rejected', NULL, $4)`,
    [
      userA.userId,
      '이번 주 핵심 업무 확정',
      '마감 순서 기준으로 확정함',
      threeDaysAgoIso,
      '이번 주 과도한 회의 거절',
    ],
  );
  await queryExecutor.query(
    `INSERT INTO action_logs (user_id, intent, status, summary, created_at)
     VALUES ($1, 'create_event', 'completed', $2, $3)`,
    [userA.userId, '일정 등록 완료', threeDaysAgoIso],
  );
  await queryExecutor.query(
    `INSERT INTO decisions (user_id, title, outcome, reason, created_at)
     VALUES ($1, $2, 'approved', $3, $4)`,
    [userB.userId, '타인 계정의 비밀 결정', '유출 금지', threeDaysAgoIso],
  );

  const recentRes = await fetch(`${baseUrl}/api/decisions/kpt-draft`, {
    headers: { Cookie: userA.cookie },
  });
  assert.equal(recentRes.status, 200);
  const recentDraft = (await recentRes.json()) as {
    period: { from: string; to: string };
    source_count: number;
    keep: string[];
    problem: string[];
    try: string[];
    message: string;
  };

  assert.equal(recentDraft.source_count, 3); // 7일 내 결정 2건 + 실행 로그 1건
  assert.ok(recentDraft.keep.length > 0);
  assert.ok(recentDraft.problem.length > 0);
  assert.ok(recentDraft.try.length > 0);

  const serialized = JSON.stringify(recentDraft);
  assert.ok(serialized.includes('이번 주 핵심 업무 확정'));
  assert.ok(!serialized.includes('8일 전 과거 결정'), '8일 전 기록은 초안에 포함되면 안 됨');
  assert.ok(!serialized.includes('8일 전 과거 실행 로그'), '8일 전 로그는 초안에 포함되면 안 됨');
  assert.ok(!serialized.includes('타인 계정의 비밀 결정'), '타인 기록은 초안에 포함되면 안 됨');
  assert.ok(!/01[016789]-?\d{3,4}-?\d{4}/.test(serialized), '초안에 연락처 패턴이 없어야 함');
});

test('규칙 기반 KPT 경계값 검증(7일 포함 vs 8일 제외) 및 하단 고정 안내 문구 확인', async () => {
  const fixedNow = new Date('2026-12-02T15:00:00+09:00');
  const exact7DaysAgo = new Date(fixedNow.getTime() - SEVEN_DAYS_MS);
  const eightDaysAgo = new Date(fixedNow.getTime() - 8 * 24 * 60 * 60 * 1000);

  const draft = buildRuleBasedKptDraft({
    now: fixedNow,
    decisions: [
      {
        id: 1,
        title: '7일 경계 결정',
        outcome: 'approved',
        reason: '경계 내 포함 확인',
        created_at: exact7DaysAgo,
      },
      {
        id: 2,
        title: '8일 전 제외 결정',
        outcome: 'rejected',
        reason: '제외 대상',
        created_at: eightDaysAgo,
      },
    ],
    actionLogs: [],
  });

  assert.equal(draft.period.from, '2026-11-25');
  assert.equal(draft.period.to, '2026-12-02');
  assert.equal(draft.source_count, 1);
  assert.ok(JSON.stringify(draft).includes('7일 경계 결정'));
  assert.ok(!JSON.stringify(draft).includes('8일 전 제외 결정'));

  const uiSource = await readFile(path.resolve('src/components/TimelinePanel.tsx'), 'utf-8');
  assert.ok(
    uiSource.includes('자동 생성된 템플릿입니다. 직접 고쳐 쓰세요.'),
    '초안 하단 필수 안내 문구가 UI에 포함되어야 합니다.',
  );
  assert.ok(uiSource.includes('이번 주 회고'), "'이번 주 회고' 버튼이 UI에 포함되어야 합니다.");
});
