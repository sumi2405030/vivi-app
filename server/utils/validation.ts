import type { Response } from 'express';
import type { QueryExecutor } from '../db/index.js';
import { sendApiError } from './auth.js';

export function parsePositiveIntId(raw: unknown): number | null {
  if (typeof raw !== 'string' || !/^[1-9]\d*$/.test(raw)) {
    return null;
  }
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export function isNonEmptyString(value: unknown, maxLength = 2000): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= maxLength;
}

export function parseOptionalText(
  value: unknown,
  maxLength = 2000,
): { valid: true; value: string | null } | { valid: false } {
  if (value === undefined || value === null) {
    return { valid: true, value: null };
  }
  if (typeof value !== 'string') {
    return { valid: false };
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    return { valid: false };
  }
  return { valid: true, value: trimmed.length === 0 ? null : trimmed };
}

export function parseDateString(value: unknown): Date | null {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return null;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function parseDateRangeFilter(
  query: Record<string, unknown>,
  columnName: 'start_at' | 'created_at',
  startParamIndex: number,
):
  | { ok: true; clauses: string[]; params: unknown[] }
  | { ok: false; message: string } {
  const clauses: string[] = [];
  const params: unknown[] = [];

  const rawFrom = query.from;
  const rawTo = query.to;
  let fromDate: Date | null = null;
  let toDate: Date | null = null;

  if (rawFrom !== undefined) {
    fromDate = parseDateString(rawFrom);
    if (!fromDate) {
      return { ok: false, message: '조회 시작 날짜(from) 형식이 올바르지 않습니다.' };
    }
    clauses.push(`${columnName} >= $${startParamIndex + params.length}`);
    params.push(fromDate.toISOString());
  }

  if (rawTo !== undefined) {
    toDate = parseDateString(rawTo);
    if (!toDate) {
      return { ok: false, message: '조회 종료 날짜(to) 형식이 올바르지 않습니다.' };
    }
    clauses.push(`${columnName} <= $${startParamIndex + params.length}`);
    params.push(toDate.toISOString());
  }

  if (fromDate && toDate && fromDate.getTime() > toDate.getTime()) {
    return { ok: false, message: '조회 시작 날짜는 종료 날짜보다 늦을 수 없습니다.' };
  }

  return { ok: true, clauses, params };
}

/**
 * plan_id가 제공된 경우 해당 plan이 현재 로그인 사용자 소유인지 서버에서 검증합니다.
 */
export async function verifyOwnedPlanId(
  db: QueryExecutor,
  planId: unknown,
  userId: number,
): Promise<{ valid: true; planId: string | null } | { valid: false; status: number; code: string; message: string }> {
  if (planId === undefined || planId === null || planId === '') {
    return { valid: true, planId: null };
  }
  if (typeof planId !== 'string' || planId.trim().length === 0) {
    return {
      valid: false,
      status: 400,
      code: 'INVALID_INPUT',
      message: '계획 ID 형식이 올바르지 않습니다.',
    };
  }
  const normalized = planId.trim();
  const result = await db.query<{ id: string }>(
    'SELECT id FROM plans WHERE id = $1 AND user_id = $2',
    [normalized, userId],
  );
  if (result.rows.length === 0) {
    return {
      valid: false,
      status: 404,
      code: 'NOT_FOUND',
      message: '요청하신 계획을 찾을 수 없습니다.',
    };
  }
  return { valid: true, planId: normalized };
}

export function handleRouteError(res: Response, error: unknown): void {
  if (error instanceof Error && error.message.includes('DATABASE_URL')) {
    sendApiError(res, 503, 'DB_UNAVAILABLE', '데이터베이스 연결 설정이 필요합니다.');
    return;
  }
  sendApiError(
    res,
    500,
    'INTERNAL_ERROR',
    '요청 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.',
  );
}
