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
import { SseHub } from '../server/utils/sseHub.js';

let baseUrl = '';
let closeServer: () => Promise<void>;
let sseHub: SseHub;
let ephemeralSecret = '';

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

interface ParsedSseEvent {
  event: string;
  data: unknown;
}

class SseReader {
  private readonly controller = new AbortController();
  private readonly readerPromise: Promise<void>;
  readonly events: ParsedSseEvent[] = [];
  rawBuffer = '';

  constructor(url: string, cookie: string) {
    this.readerPromise = this.connect(url, cookie);
  }

  private async connect(url: string, cookie: string): Promise<void> {
    const res = await fetch(url, {
      headers: { Accept: 'text/event-stream', Cookie: cookie },
      signal: this.controller.signal,
    });
    assert.equal(res.status, 200);
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();

    let pending = '';
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        this.rawBuffer += chunk;
        pending += chunk;

        const frames = pending.split('\n\n');
        pending = frames.pop() ?? '';
        for (const frame of frames) {
          const lines = frame.split('\n');
          let eventName = 'message';
          let dataLine = '';
          for (const line of lines) {
            if (line.startsWith('event:')) {
              eventName = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataLine = line.slice(5).trim();
            }
          }
          if (dataLine) {
            this.events.push({ event: eventName, data: JSON.parse(dataLine) });
          }
        }
      }
    } catch {
      // AbortError on close
    }
  }

  async waitFor(
    predicate: (events: ParsedSseEvent[]) => boolean,
    timeoutMs = 2500,
  ): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (predicate(this.events)) return;
      await new Promise((r) => setTimeout(r, 30));
    }
    throw new Error(`SSE 대기 시간 초과 (${timeoutMs}ms). 수신 이벤트: ${JSON.stringify(this.events)}`);
  }

  async close(): Promise<void> {
    this.controller.abort();
    await this.readerPromise;
  }
}

before(async () => {
  ephemeralSecret = crypto.randomBytes(32).toString('hex');
  process.env.JWT_SECRET = ephemeralSecret;

  const mem = newDb();
  const pgAdapter = mem.adapters.createPg();
  const pool = new pgAdapter.Pool();

  const schemaSql = await readFile(path.resolve('server/db/schema.sql'), 'utf-8');
  await pool.query(schemaSql);

  const queryExecutor: QueryExecutor = {
    query: (text, params) => pool.query(text, params),
  };

  sseHub = new SseHub();
  const app = createApp({
    db: queryExecutor,
    checkHealth: async () => 'connected',
    sseHub,
  });

  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  const address = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;
  closeServer = () =>
    new Promise((resolve, reject) => {
      sseHub.closeAll();
      server.close((err) => (err ? reject(err) : resolve()));
    });
});

after(async () => {
  if (closeServer) {
    await closeServer();
  }
  delete process.env.JWT_SECRET;
});

test('GET /api/stream 비로그인·만료 401 및 동일 계정 2창 실시간 동기화·타 계정 격리', async () => {
  // 1. 비로그인 401
  const anonRes = await fetch(`${baseUrl}/api/stream`);
  assert.equal(anonRes.status, 401);

  // 2. 만료 토큰 401 SESSION_EXPIRED
  const expiredToken = jwt.sign({ sub: '1', email: 'ssea@example.com' }, ephemeralSecret, {
    expiresIn: -5,
  });
  const expiredRes = await fetch(`${baseUrl}/api/stream`, {
    headers: { Cookie: `vivi_token=${expiredToken}` },
  });
  assert.equal(expiredRes.status, 401);
  const expiredBody = (await expiredRes.json()) as { error: { code: string } };
  assert.equal(expiredBody.error.code, 'SESSION_EXPIRED');

  // 3. 계정 A 2개 창(streamA1, streamA2) + 계정 B 1개 창(streamB) 연결
  const cookieA = await signupUser('ssea@example.com', 'pass1234');
  const cookieB = await signupUser('sseb@example.com', 'pass1234');

  const streamA1 = new SseReader(`${baseUrl}/api/stream`, cookieA);
  const streamA2 = new SseReader(`${baseUrl}/api/stream`, cookieA);
  const streamB = new SseReader(`${baseUrl}/api/stream`, cookieB);

  try {
    // retry: 3000 확인
    await new Promise((r) => setTimeout(r, 120));
    assert.match(streamA2.rawBuffer, /retry:\s*3000/);

    // 4. 창 A에서 할 일 추가 -> 창 B(streamA2)에 data.changed 수신, 계정 B(streamB)는 미수신
    const taskRes = await fetch(`${baseUrl}/api/tasks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ title: '실시간 동기화 할 일' }),
    });
    assert.equal(taskRes.status, 201);

    await streamA2.waitFor((evts) =>
      evts.some(
        (e) =>
          e.event === 'data.changed' &&
          (e.data as { resource?: string; action?: string }).resource === 'tasks' &&
          (e.data as { action?: string }).action === 'created',
      ),
    );

    // 5. 창 A에서 명령 해석 -> 창 B(streamA2)에 plan.created 수신
    const interpretRes = await fetch(`${baseUrl}/api/assistant/interpret`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ text: '우유 사기' }),
    });
    assert.equal(interpretRes.status, 200);
    const interpretBody = (await interpretRes.json()) as { plan: { id: string } };

    await streamA2.waitFor((evts) =>
      evts.some(
        (e) =>
          e.event === 'plan.created' &&
          (e.data as { plan?: { id?: string; status?: string } }).plan?.id ===
            interpretBody.plan.id &&
          (e.data as { plan?: { status?: string } }).plan?.status === 'awaiting_approval',
      ),
    );

    // 6. 창 A에서 계획 카드 승인 -> 창 B(streamA2)에 plan.updated(status === 'completed') 수신
    const execRes = await fetch(`${baseUrl}/api/assistant/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ plan_id: interpretBody.plan.id, approved: true }),
    });
    assert.equal(execRes.status, 200);

    await streamA2.waitFor((evts) =>
      evts.some(
        (e) =>
          e.event === 'plan.updated' &&
          (e.data as { plan?: { id?: string; status?: string } }).plan?.id ===
            interpretBody.plan.id &&
          (e.data as { plan?: { status?: string } }).plan?.status === 'completed',
      ),
    );

    // 7. 계정 B 채널에는 어떠한 계정 A 이벤트도 전달되지 않음
    await new Promise((r) => setTimeout(r, 150));
    assert.equal(streamB.events.length, 0);
  } finally {
    await Promise.all([streamA1.close(), streamA2.close(), streamB.close()]);
  }
});
