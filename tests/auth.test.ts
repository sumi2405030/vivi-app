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

function extractCookiePair(setCookieHeaders: string[]): string {
  const target = setCookieHeaders.find((item) => item.startsWith('vivi_token='));
  assert.ok(target, 'vivi_token 쿠키가 설정되어야 합니다.');
  return target.split(';')[0];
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

test('가입 → DB 해시 확인 → 새로고침(/api/auth/me) → 로그아웃 → 로그인 전체 흐름', async () => {
  const testEmail = 'test1@example.com';
  const shortPassword = 'pass123'; // 7자
  const validPassword = 'pass1234'; // 8자

  // 1. 비밀번호 7자 -> 400
  const shortRes = await fetch(`${baseUrl}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: testEmail, password: shortPassword }),
  });
  assert.equal(shortRes.status, 400);
  const shortBody = (await shortRes.json()) as { error: { code: string } };
  assert.equal(shortBody.error.code, 'INVALID_INPUT');

  // 2. 잘못된 이메일 형식 -> 400
  const badEmailRes = await fetch(`${baseUrl}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'not-an-email', password: validPassword }),
  });
  assert.equal(badEmailRes.status, 400);

  // 3. 비밀번호 8자 정상 가입 -> 201 + httpOnly/SameSite=Lax/2시간 쿠키
  const signupRes = await fetch(`${baseUrl}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: testEmail, password: validPassword }),
  });
  assert.equal(signupRes.status, 201);
  const signupBody = (await signupRes.json()) as { user: Record<string, unknown> };
  assert.equal(signupBody.user.email, testEmail);
  assert.equal('password' in signupBody.user, false);
  assert.equal('password_hash' in signupBody.user, false);

  const setCookies = signupRes.headers.getSetCookie();
  const rawCookieHeader = setCookies.find((item) => item.startsWith('vivi_token=')) ?? '';
  assert.match(rawCookieHeader, /HttpOnly/i);
  assert.match(rawCookieHeader, /SameSite=Lax/i);
  assert.match(rawCookieHeader, /Max-Age=7200/i);

  let sessionCookie = extractCookiePair(setCookies);

  // 4. 중복 이메일 가입 -> 409
  const dupRes = await fetch(`${baseUrl}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: testEmail, password: validPassword }),
  });
  assert.equal(dupRes.status, 409);
  const dupBody = (await dupRes.json()) as { error: { code: string } };
  assert.equal(dupBody.error.code, 'EMAIL_ALREADY_EXISTS');

  // 5. DB 직접 조회로 평문 비밀번호 부재 및 bcrypt 해시 확인
  const dbCheck = await queryExecutor.query<{
    id: number;
    email: string;
    password_hash: string;
  }>('SELECT id, email, password_hash FROM users WHERE email = $1', [testEmail]);
  assert.equal(dbCheck.rows.length, 1);
  assert.equal(dbCheck.rows[0].email, testEmail);
  assert.notEqual(dbCheck.rows[0].password_hash, validPassword);
  assert.match(dbCheck.rows[0].password_hash, /^\$2[aby]\$/);
  assert.equal('password' in dbCheck.rows[0], false);

  // 6. 새로고침 시뮬레이션 (/api/auth/me) -> 200
  const meAfterSignup = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Cookie: sessionCookie },
  });
  assert.equal(meAfterSignup.status, 200);
  const meBody = (await meAfterSignup.json()) as { user: Record<string, unknown> };
  assert.equal(meBody.user.email, testEmail);
  assert.equal('password_hash' in meBody.user, false);

  // 7. 로그아웃 -> 200 + 쿠키 만료
  const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
    method: 'POST',
    headers: { Cookie: sessionCookie },
  });
  assert.equal(logoutRes.status, 200);
  const logoutSetCookie = logoutRes.headers.getSetCookie().join('; ');
  assert.match(logoutSetCookie, /vivi_token=;/);

  // 비로그인 /api/auth/me -> 401
  const meAfterLogout = await fetch(`${baseUrl}/api/auth/me`);
  assert.equal(meAfterLogout.status, 401);

  // 8. 잘못된 비밀번호 로그인 -> 401 + 통일 문구
  const wrongPwRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: testEmail, password: 'wrongpassword' }),
  });
  assert.equal(wrongPwRes.status, 401);
  const wrongPwBody = (await wrongPwRes.json()) as { error: { code: string; message: string } };
  assert.equal(wrongPwBody.error.code, 'INVALID_CREDENTIALS');
  assert.equal(wrongPwBody.error.message, '이메일 또는 비밀번호가 맞지 않아요');

  // 9. 미가입 이메일 로그인 -> 401 + 동일 통일 문구
  const unknownEmailRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'missing@example.com', password: validPassword }),
  });
  assert.equal(unknownEmailRes.status, 401);
  const unknownEmailBody = (await unknownEmailRes.json()) as { error: { message: string } };
  assert.equal(unknownEmailBody.error.message, '이메일 또는 비밀번호가 맞지 않아요');

  // 10. 올바른 로그인 -> 200 + 쿠키 발급 + /api/auth/me 200
  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: testEmail, password: validPassword }),
  });
  assert.equal(loginRes.status, 200);
  sessionCookie = extractCookiePair(loginRes.headers.getSetCookie());

  const meAfterLogin = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Cookie: sessionCookie },
  });
  assert.equal(meAfterLogin.status, 200);

  // 11. 만료된 JWT 쿠키 -> 401 SESSION_EXPIRED
  const expiredToken = jwt.sign(
    { sub: String(dbCheck.rows[0].id), email: testEmail },
    ephemeralSecret,
    { expiresIn: -10 },
  );
  const expiredRes = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Cookie: `vivi_token=${expiredToken}` },
  });
  assert.equal(expiredRes.status, 401);
  const expiredBody = (await expiredRes.json()) as { error: { code: string } };
  assert.equal(expiredBody.error.code, 'SESSION_EXPIRED');
});
