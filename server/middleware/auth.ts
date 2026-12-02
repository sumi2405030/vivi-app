import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import {
  AUTH_COOKIE_NAME,
  ConfigError,
  sendApiError,
  verifyAuthToken,
} from '../utils/auth.js';

export interface AuthenticatedUser {
  id: number;
  email: string;
  expMs?: number;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}

/**
 * httpOnly JWT 쿠키를 검증해 req.user에 현재 로그인 사용자를 설정합니다.
 * 쿠키가 없거나 만료·변조된 경우 401을 반환합니다.
 */
export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = req.cookies?.[AUTH_COOKIE_NAME];
  if (typeof token !== 'string' || token.length === 0) {
    sendApiError(res, 401, 'UNAUTHORIZED', '로그인이 필요합니다. 먼저 로그인해 주세요.');
    return;
  }

  try {
    const payload = verifyAuthToken(token);
    req.user = {
      id: payload.userId,
      email: payload.email,
      ...(payload.expMs ? { expMs: payload.expMs } : {}),
    };
    next();
  } catch (error) {
    if (error instanceof ConfigError) {
      sendApiError(res, 500, 'SERVER_MISCONFIGURED', '서버 인증 설정을 확인해 주세요.');
      return;
    }
    if (error instanceof jwt.TokenExpiredError) {
      sendApiError(res, 401, 'SESSION_EXPIRED', '인증이 만료되었습니다. 다시 로그인해 주세요.');
      return;
    }
    sendApiError(res, 401, 'UNAUTHORIZED', '인증 정보가 올바르지 않습니다. 다시 로그인해 주세요.');
  }
}
