import bcrypt from 'bcrypt';
import { Router, type Response } from 'express';
import type { QueryExecutor } from '../db/index.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import {
  AUTH_COOKIE_NAME,
  ConfigError,
  getAuthCookieOptions,
  getClearCookieOptions,
  isValidEmail,
  isValidPassword,
  normalizeEmail,
  sendApiError,
  signAuthToken,
} from '../utils/auth.js';

const BCRYPT_ROUNDS = 10;
const UNIFIED_LOGIN_FAILURE_MESSAGE = '이메일 또는 비밀번호가 맞지 않아요';

interface UserRow {
  id: number;
  email: string;
  password_hash?: string;
  created_at: Date | string;
}

function handleUnexpectedAuthError(res: Response, error: unknown): void {
  if (error instanceof ConfigError) {
    sendApiError(res, 500, 'SERVER_MISCONFIGURED', '서버 인증 설정을 확인해 주세요.');
    return;
  }
  const pgCode = typeof error === 'object' && error !== null && 'code' in error
    ? String((error as { code?: unknown }).code)
    : '';
  if (pgCode === '23505') {
    sendApiError(res, 409, 'EMAIL_ALREADY_EXISTS', '이미 등록된 이메일입니다. 로그인해 주세요.');
    return;
  }
  if (error instanceof Error && error.message.includes('DATABASE_URL')) {
    sendApiError(res, 503, 'DB_UNAVAILABLE', '데이터베이스 연결 설정이 필요합니다.');
    return;
  }
  sendApiError(res, 500, 'INTERNAL_ERROR', '요청 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.');
}

export function createAuthRouter(getDb: () => QueryExecutor): Router {
  const router = Router();

  router.post('/signup', async (req, res) => {
    const rawEmail = req.body?.email;
    const rawPassword = req.body?.password;

    if (typeof rawEmail !== 'string' || !isValidPassword(rawPassword)) {
      sendApiError(
        res,
        400,
        'INVALID_INPUT',
        '이메일 형식과 비밀번호(최소 8자)를 다시 확인해 주세요.',
      );
      return;
    }

    const email = normalizeEmail(rawEmail);
    if (!isValidEmail(email)) {
      sendApiError(
        res,
        400,
        'INVALID_INPUT',
        '이메일 형식과 비밀번호(최소 8자)를 다시 확인해 주세요.',
      );
      return;
    }

    try {
      const db = getDb();
      const existing = await db.query<{ id: number }>(
        'SELECT id FROM users WHERE email = $1',
        [email],
      );

      if (existing.rows.length > 0) {
        sendApiError(res, 409, 'EMAIL_ALREADY_EXISTS', '이미 등록된 이메일입니다. 로그인해 주세요.');
        return;
      }

      const passwordHash = await bcrypt.hash(rawPassword, BCRYPT_ROUNDS);
      const inserted = await db.query<UserRow>(
        'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, email, created_at',
        [email, passwordHash],
      );

      const user = inserted.rows[0];
      const token = signAuthToken({ id: user.id, email: user.email });
      res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions());

      res.status(201).json({
        user: {
          id: user.id,
          email: user.email,
          created_at: user.created_at,
        },
      });
    } catch (error) {
      handleUnexpectedAuthError(res, error);
    }
  });

  router.post('/login', async (req, res) => {
    const rawEmail = req.body?.email;
    const rawPassword = req.body?.password;

    if (
      typeof rawEmail !== 'string' ||
      rawEmail.trim().length === 0 ||
      typeof rawPassword !== 'string' ||
      rawPassword.length === 0
    ) {
      sendApiError(res, 400, 'INVALID_INPUT', '이메일과 비밀번호를 모두 입력해 주세요.');
      return;
    }

    const email = normalizeEmail(rawEmail);
    if (!isValidEmail(email)) {
      sendApiError(res, 401, 'INVALID_CREDENTIALS', UNIFIED_LOGIN_FAILURE_MESSAGE);
      return;
    }

    try {
      const db = getDb();
      const result = await db.query<UserRow>(
        'SELECT id, email, password_hash, created_at FROM users WHERE email = $1',
        [email],
      );

      const user = result.rows[0];
      if (!user || typeof user.password_hash !== 'string') {
        sendApiError(res, 401, 'INVALID_CREDENTIALS', UNIFIED_LOGIN_FAILURE_MESSAGE);
        return;
      }

      const matches = await bcrypt.compare(rawPassword, user.password_hash);
      if (!matches) {
        sendApiError(res, 401, 'INVALID_CREDENTIALS', UNIFIED_LOGIN_FAILURE_MESSAGE);
        return;
      }

      const token = signAuthToken({ id: user.id, email: user.email });
      res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions());

      res.status(200).json({
        user: {
          id: user.id,
          email: user.email,
          created_at: user.created_at,
        },
      });
    } catch (error) {
      handleUnexpectedAuthError(res, error);
    }
  });

  router.post('/logout', requireAuth, (_req: AuthenticatedRequest, res) => {
    res.clearCookie(AUTH_COOKIE_NAME, getClearCookieOptions());
    res.status(200).json({
      ok: true,
      message: '안전하게 로그아웃되었습니다.',
    });
  });

  router.get('/me', requireAuth, async (req: AuthenticatedRequest, res) => {
    const authUser = req.user;
    if (!authUser) {
      sendApiError(res, 401, 'UNAUTHORIZED', '로그인이 필요합니다. 먼저 로그인해 주세요.');
      return;
    }

    try {
      const db = getDb();
      const result = await db.query<UserRow>(
        'SELECT id, email, created_at FROM users WHERE id = $1',
        [authUser.id],
      );

      const user = result.rows[0];
      if (!user) {
        res.clearCookie(AUTH_COOKIE_NAME, getClearCookieOptions());
        sendApiError(res, 401, 'UNAUTHORIZED', '인증 정보를 확인할 수 없습니다. 다시 로그인해 주세요.');
        return;
      }

      res.status(200).json({
        user: {
          id: user.id,
          email: user.email,
          created_at: user.created_at,
        },
      });
    } catch (error) {
      handleUnexpectedAuthError(res, error);
    }
  });

  return router;
}
