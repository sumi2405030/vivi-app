import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { newDb } from 'pg-mem';
import { createApp } from '../server/app.js';
import type { QueryExecutor } from '../server/db/index.js';
import { createWeatherService, type FetchLike } from '../server/utils/weather.js';

let baseUrl = '';
let closeServer: () => Promise<void>;
let sessionCookie = '';
let simulatedNow = 1_700_000_000_000;
let upstreamCalls = 0;
let fetchBehavior: 'normal' | 'network_error' | 'timeout' = 'normal';

function extractCookiePair(res: Response): string {
  const target = res.headers.getSetCookie().find((item) => item.startsWith('vivi_token='));
  assert.ok(target, 'vivi_token 쿠키가 필요합니다.');
  return target.split(';')[0];
}

const mockOpenMeteoFetch: FetchLike = async (input, init) => {
  upstreamCalls += 1;
  const url = String(input);

  if (fetchBehavior === 'network_error') {
    throw new Error('ECONNREFUSED');
  }

  if (fetchBehavior === 'timeout') {
    await new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        reject(new DOMException('The operation was aborted', 'AbortError'));
      });
    });
  }

  if (url.startsWith('https://geocoding-api.open-meteo.com/v1/search')) {
    const parsed = new URL(url);
    const name = parsed.searchParams.get('name');
    if (name === 'Seoul') {
      return new Response(
        JSON.stringify({
          results: [
            {
              id: 1835848,
              name: '서울특별시',
              latitude: 37.566,
              longitude: 126.9784,
              country_code: 'KR',
              timezone: 'Asia/Seoul',
            },
          ],
          generationtime_ms: 0.1,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    return new Response(JSON.stringify({ generationtime_ms: 0.2 }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  if (url.startsWith('https://api.open-meteo.com/v1/forecast')) {
    return new Response(
      JSON.stringify({
        latitude: 37.55,
        longitude: 127.0,
        timezone: 'GMT',
        current_units: { temperature_2m: '°C', weather_code: 'wmo code' },
        current: { time: '2026-12-02T05:15', interval: 900, temperature_2m: 9.9, weather_code: 1 },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }

  throw new Error(`허용되지 않은 외부 URL 호출: ${url}`);
};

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

  const weatherService = createWeatherService({
    fetchFn: mockOpenMeteoFetch,
    timeoutMs: 80,
    nowFn: () => simulatedNow,
  });

  const app = createApp({
    db: queryExecutor,
    checkHealth: async () => 'connected',
    weatherService,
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
    body: JSON.stringify({ email: 'weather1@example.com', password: 'password123' }),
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

test('날씨 API: 인증·파라미터 검증, 서울 조회, 10분 캐시, 없는 도시/타임아웃/인터넷 차단 503 및 폴백 동작', async () => {
  // 1. 비로그인 -> 401
  const anonRes = await fetch(`${baseUrl}/api/weather?city=Seoul`);
  assert.equal(anonRes.status, 401);

  // 2. city 누락 -> 400 INVALID_QUERY
  const emptyRes = await fetch(`${baseUrl}/api/weather?city=`, {
    headers: { Cookie: sessionCookie },
  });
  assert.equal(emptyRes.status, 400);
  const emptyBody = (await emptyRes.json()) as { error: { code: string } };
  assert.equal(emptyBody.error.code, 'INVALID_QUERY');

  // 3. "서울" 조회 -> Open-Meteo 2단계 호출 후 200 반환
  fetchBehavior = 'normal';
  upstreamCalls = 0;
  const seoulRes1 = await fetch(`${baseUrl}/api/weather?city=${encodeURIComponent('서울')}`, {
    headers: { Cookie: sessionCookie },
  });
  assert.equal(seoulRes1.status, 200);
  const seoulData1 = (await seoulRes1.json()) as {
    city: string;
    temperature_c: number;
    condition_text: string;
    cached: boolean;
  };
  assert.equal(seoulData1.city, '서울특별시');
  assert.equal(seoulData1.temperature_c, 9.9);
  assert.equal(seoulData1.condition_text, '대체로 맑음');
  assert.equal(seoulData1.cached, false);
  assert.equal(upstreamCalls, 2);

  // 4. 10분 이내 동일 도시(Seoul) 재조회 -> 캐시 적중 (외부 호출 0 추가)
  simulatedNow += 5 * 60 * 1000;
  const seoulRes2 = await fetch(`${baseUrl}/api/weather?city=Seoul`, {
    headers: { Cookie: sessionCookie },
  });
  assert.equal(seoulRes2.status, 200);
  const seoulData2 = (await seoulRes2.json()) as { cached: boolean };
  assert.equal(seoulData2.cached, true);
  assert.equal(upstreamCalls, 2);

  // 5. 10분 경과 후 재조회 -> 캐시 만료되어 재호출
  simulatedNow += 5 * 60 * 1000 + 1;
  const seoulRes3 = await fetch(`${baseUrl}/api/weather?city=Seoul`, {
    headers: { Cookie: sessionCookie },
  });
  assert.equal(seoulRes3.status, 200);
  const seoulData3 = (await seoulRes3.json()) as { cached: boolean };
  assert.equal(seoulData3.cached, false);
  assert.equal(upstreamCalls, 4);

  // 6. 없는 도시 -> 503 WEATHER_UNAVAILABLE
  const missingRes = await fetch(
    `${baseUrl}/api/weather?city=${encodeURIComponent('없는도시xyz')}`,
    { headers: { Cookie: sessionCookie } },
  );
  assert.equal(missingRes.status, 503);
  const missingBody = (await missingRes.json()) as { error: { code: string; message: string } };
  assert.equal(missingBody.error.code, 'WEATHER_UNAVAILABLE');
  assert.ok(missingBody.error.message.includes('찾을 수 없습니다'));

  // 7. 인터넷 차단(네트워크 오류) -> 503 WEATHER_UNAVAILABLE
  fetchBehavior = 'network_error';
  const netErrRes = await fetch(`${baseUrl}/api/weather?city=Busan`, {
    headers: { Cookie: sessionCookie },
  });
  assert.equal(netErrRes.status, 503);
  const netErrBody = (await netErrRes.json()) as { error: { code: string } };
  assert.equal(netErrBody.error.code, 'WEATHER_UNAVAILABLE');

  // 8. 타임아웃 -> 503 WEATHER_UNAVAILABLE
  fetchBehavior = 'timeout';
  const timeoutRes = await fetch(`${baseUrl}/api/weather?city=Jeju`, {
    headers: { Cookie: sessionCookie },
  });
  assert.equal(timeoutRes.status, 503);
  const timeoutBody = (await timeoutRes.json()) as { error: { code: string } };
  assert.equal(timeoutBody.error.code, 'WEATHER_UNAVAILABLE');

  // 9. 날씨가 실패해도 할 일 CRUD 및 명령 해석 등 앱 기능은 정상 동작
  const taskRes = await fetch(`${baseUrl}/api/tasks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
    body: JSON.stringify({ title: '날씨 장애 중 할 일' }),
  });
  assert.equal(taskRes.status, 201);

  const interpretSeoul = await fetch(`${baseUrl}/api/assistant/interpret`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
    body: JSON.stringify({ text: '서울 날씨' }),
  });
  assert.equal(interpretSeoul.status, 200);
  const interpretSeoulBody = (await interpretSeoul.json()) as {
    plan: { intent: string; slots: { city: string } };
  };
  assert.equal(interpretSeoulBody.plan.intent, 'get_weather');
  assert.equal(interpretSeoulBody.plan.slots.city, 'Seoul');

  const interpretMissing = await fetch(`${baseUrl}/api/assistant/interpret`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
    body: JSON.stringify({ text: '없는도시xyz 날씨' }),
  });
  assert.equal(interpretMissing.status, 200);
  const interpretMissingBody = (await interpretMissing.json()) as {
    plan: { intent: string; slots: { city: string } };
  };
  assert.equal(interpretMissingBody.plan.intent, 'get_weather');
  assert.equal(interpretMissingBody.plan.slots.city, '없는도시xyz');
});
