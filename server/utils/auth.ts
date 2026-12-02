import type { CookieOptions, Response } from 'express';
import jwt from 'jsonwebtoken';

export const AUTH_COOKIE_NAME = 'vivi_token';
const AUTH_EXPIRES_IN = '2h';
const AUTH_MAX_AGE_MS = 2 * 60 * 60 * 1000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface AuthTokenPayload {
  userId: number;
  email: string;
  expMs?: number;
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

/**
 * JWT 비밀키를 환경 변수에서만 읽어 옵니다.
 */
export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET?.trim();
  if (!secret) {
    throw new ConfigError('JWT_SECRET 환경 변수가 설정되지 않았습니다.');
  }
  return secret;
}

/**
 * httpOnly, SameSite=Lax, 만료 2시간(배포 시 Secure) 쿠키 옵션을 반환합니다.
 */
export function getAuthCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: AUTH_MAX_AGE_MS,
  };
}

/**
 * 쿠키 삭제 시 동일한 속성으로 만료 처리합니다.
 */
export function getClearCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  };
}

export function signAuthToken(user: { id: number; email: string }): string {
  return jwt.sign({ sub: String(user.id), email: user.email }, getJwtSecret(), {
    expiresIn: AUTH_EXPIRES_IN,
  });
}

export function verifyAuthToken(token: string): AuthTokenPayload {
  const decoded = jwt.verify(token, getJwtSecret());
  if (typeof decoded === 'string' || !decoded.sub || typeof decoded.email !== 'string') {
    throw new jwt.JsonWebTokenError('유효하지 않은 토큰 페이로드입니다.');
  }

  const userId = Number(decoded.sub);
  if (!Number.isInteger(userId) || userId <= 0) {
    throw new jwt.JsonWebTokenError('유효하지 않은 사용자 식별자입니다.');
  }

  return {
    userId,
    email: decoded.email,
    ...(typeof decoded.exp === 'number' ? { expMs: decoded.exp * 1000 } : {}),
  };
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return email.length > 0 && email.length <= 254 && EMAIL_PATTERN.test(email);
}

export function isValidPassword(password: unknown): password is string {
  return typeof password === 'string' && password.length >= 8 && password.length <= 128;
}

export function sendApiError(res: Response, status: number, code: string, message: string): void {
  res.status(status).json({
    error: {
      code,
      message,
    },
  });
}
