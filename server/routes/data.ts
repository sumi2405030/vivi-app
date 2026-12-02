import { Router } from 'express';
import type { QueryExecutor } from '../db/index.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { sendApiError } from '../utils/auth.js';
import {
  buildRuleBasedKptDraft,
  SEVEN_DAYS_MS,
  type KptActionLogRow,
  type KptDecisionRow,
} from '../utils/kptDraft.js';
import type { SseHub } from '../utils/sseHub.js';
import {
  handleRouteError,
  isNonEmptyString,
  parseDateRangeFilter,
  parseDateString,
  parseOptionalText,
  verifyOwnedPlanId,
} from '../utils/validation.js';
import { createResourceRouter, type ResourceConfig } from './resourceRouter.js';

const DECISION_OUTCOMES = new Set(['approved', 'rejected', 'cancelled']);
const LOG_STATUSES = new Set(['completed', 'failed', 'rejected']);

function parseDueDate(
  value: unknown,
): { valid: true; value: string | null } | { valid: false } {
  if (value === undefined || value === null || value === '') {
    return { valid: true, value: null };
  }
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return { valid: false };
  }
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return { valid: false };
  }
  return { valid: true, value };
}

const tasksConfig: ResourceConfig = {
  table: 'tasks',
  columns: ['id', 'title', 'completed', 'due_date', 'created_at', 'updated_at'],
  orderBy: 'created_at DESC, id DESC',
  hasUpdatedAt: true,
  parseListFilter(query, startParamIndex) {
    if (query.completed === undefined) {
      return { ok: true, extraWhere: [], params: [] };
    }
    if (query.completed !== 'true' && query.completed !== 'false') {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_QUERY',
        message: 'completed 필터는 true 또는 false만 사용할 수 있습니다.',
      };
    }
    return {
      ok: true,
      extraWhere: [`completed = $${startParamIndex}`],
      params: [query.completed === 'true'],
    };
  },
  parseCreate(body) {
    if (!isNonEmptyString(body.title, 200)) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_INPUT',
        message: '할 일 제목을 1자 이상 200자 이하로 입력해 주세요.',
      };
    }
    const dueDate = parseDueDate(body.due_date);
    if (!dueDate.valid) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_INPUT',
        message: '마감일 형식이 올바르지 않습니다. (YYYY-MM-DD)',
      };
    }
    return {
      ok: true,
      columns: ['title', 'completed', 'due_date'],
      values: [body.title.trim(), false, dueDate.value],
    };
  },
  parsePatch(body) {
    const assignments: string[] = [];
    const values: unknown[] = [];

    if (body.title !== undefined) {
      if (!isNonEmptyString(body.title, 200)) {
        return {
          ok: false,
          status: 400,
          code: 'INVALID_INPUT',
          message: '할 일 제목을 1자 이상 200자 이하로 입력해 주세요.',
        };
      }
      values.push(body.title.trim());
      assignments.push(`title = $${values.length}`);
    }

    if (body.completed !== undefined) {
      if (typeof body.completed !== 'boolean') {
        return {
          ok: false,
          status: 400,
          code: 'INVALID_INPUT',
          message: '완료 여부는 true 또는 false여야 합니다.',
        };
      }
      values.push(body.completed);
      assignments.push(`completed = $${values.length}`);
    }

    if (body.due_date !== undefined) {
      const dueDate = parseDueDate(body.due_date);
      if (!dueDate.valid) {
        return {
          ok: false,
          status: 400,
          code: 'INVALID_INPUT',
          message: '마감일 형식이 올바르지 않습니다. (YYYY-MM-DD)',
        };
      }
      values.push(dueDate.value);
      assignments.push(`due_date = $${values.length}`);
    }

    if (assignments.length === 0) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_INPUT',
        message: '수정할 항목을 하나 이상 입력해 주세요.',
      };
    }

    return { ok: true, assignments, values };
  },
};

const memosConfig: ResourceConfig = {
  table: 'memos',
  columns: ['id', 'title', 'content', 'created_at', 'updated_at'],
  orderBy: 'created_at DESC, id DESC',
  hasUpdatedAt: true,
  parseCreate(body) {
    const title = parseOptionalText(body.title, 200);
    if (!title.valid) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_INPUT',
        message: '메모 제목 형식이 올바르지 않습니다.',
      };
    }
    if (!isNonEmptyString(body.content, 500)) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_INPUT',
        message: '메모 내용을 1자 이상 500자 이하로 입력해 주세요.',
      };
    }
    return {
      ok: true,
      columns: ['title', 'content'],
      values: [title.value, body.content.trim()],
    };
  },
  parsePatch(body) {
    const assignments: string[] = [];
    const values: unknown[] = [];

    if (body.title !== undefined) {
      const title = parseOptionalText(body.title, 200);
      if (!title.valid) {
        return {
          ok: false,
          status: 400,
          code: 'INVALID_INPUT',
          message: '메모 제목 형식이 올바르지 않습니다.',
        };
      }
      values.push(title.value);
      assignments.push(`title = $${values.length}`);
    }

    if (body.content !== undefined) {
      if (!isNonEmptyString(body.content, 500)) {
        return {
          ok: false,
          status: 400,
          code: 'INVALID_INPUT',
          message: '메모 내용을 1자 이상 500자 이하로 입력해 주세요.',
        };
      }
      values.push(body.content.trim());
      assignments.push(`content = $${values.length}`);
    }

    if (assignments.length === 0) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_INPUT',
        message: '수정할 항목을 하나 이상 입력해 주세요.',
      };
    }

    return { ok: true, assignments, values };
  },
};

const eventsConfig: ResourceConfig = {
  table: 'events',
  columns: ['id', 'title', 'start_at', 'end_at', 'description', 'created_at', 'updated_at'],
  orderBy: 'start_at ASC, id ASC',
  hasUpdatedAt: true,
  parseListFilter(query, startParamIndex) {
    const range = parseDateRangeFilter(query, 'start_at', startParamIndex);
    if (!range.ok) {
      return { ok: false, status: 400, code: 'INVALID_QUERY', message: range.message };
    }
    return { ok: true, extraWhere: range.clauses, params: range.params };
  },
  parseCreate(body) {
    if (!isNonEmptyString(body.title, 200)) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_INPUT',
        message: '일정 제목을 1자 이상 200자 이하로 입력해 주세요.',
      };
    }
    const startAt = parseDateString(body.start_at);
    const endAt = parseDateString(body.end_at);
    if (!startAt || !endAt || endAt.getTime() < startAt.getTime()) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_INPUT',
        message: '시작 시간과 종료 시간을 올바르게 입력해 주세요.',
      };
    }
    const description = parseOptionalText(body.description, 2000);
    if (!description.valid) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_INPUT',
        message: '일정 설명 형식이 올바르지 않습니다.',
      };
    }
    return {
      ok: true,
      columns: ['title', 'start_at', 'end_at', 'description'],
      values: [body.title.trim(), startAt.toISOString(), endAt.toISOString(), description.value],
    };
  },
  async parsePatch(body, db, userId, itemId) {
    const existingRes = await db.query<{ start_at: Date | string; end_at: Date | string }>(
      'SELECT start_at, end_at FROM events WHERE id = $1 AND user_id = $2',
      [itemId, userId],
    );
    if (existingRes.rows.length === 0) {
      return {
        ok: false,
        status: 404,
        code: 'NOT_FOUND',
        message: '요청하신 항목을 찾을 수 없습니다.',
      };
    }

    const assignments: string[] = [];
    const values: unknown[] = [];

    if (body.title !== undefined) {
      if (!isNonEmptyString(body.title, 200)) {
        return {
          ok: false,
          status: 400,
          code: 'INVALID_INPUT',
          message: '일정 제목을 1자 이상 200자 이하로 입력해 주세요.',
        };
      }
      values.push(body.title.trim());
      assignments.push(`title = $${values.length}`);
    }

    let nextStart = new Date(existingRes.rows[0].start_at);
    let nextEnd = new Date(existingRes.rows[0].end_at);

    if (body.start_at !== undefined) {
      const parsedStart = parseDateString(body.start_at);
      if (!parsedStart) {
        return {
          ok: false,
          status: 400,
          code: 'INVALID_INPUT',
          message: '시작 시간 형식이 올바르지 않습니다.',
        };
      }
      nextStart = parsedStart;
      values.push(parsedStart.toISOString());
      assignments.push(`start_at = $${values.length}`);
    }

    if (body.end_at !== undefined) {
      const parsedEnd = parseDateString(body.end_at);
      if (!parsedEnd) {
        return {
          ok: false,
          status: 400,
          code: 'INVALID_INPUT',
          message: '종료 시간 형식이 올바르지 않습니다.',
        };
      }
      nextEnd = parsedEnd;
      values.push(parsedEnd.toISOString());
      assignments.push(`end_at = $${values.length}`);
    }

    if (nextEnd.getTime() < nextStart.getTime()) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_INPUT',
        message: '종료 시간은 시작 시간보다 빠를 수 없습니다.',
      };
    }

    if (body.description !== undefined) {
      const description = parseOptionalText(body.description, 2000);
      if (!description.valid) {
        return {
          ok: false,
          status: 400,
          code: 'INVALID_INPUT',
          message: '일정 설명 형식이 올바르지 않습니다.',
        };
      }
      values.push(description.value);
      assignments.push(`description = $${values.length}`);
    }

    if (assignments.length === 0) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_INPUT',
        message: '수정할 항목을 하나 이상 입력해 주세요.',
      };
    }

    return { ok: true, assignments, values };
  },
};

const decisionsConfig: ResourceConfig = {
  table: 'decisions',
  columns: ['id', 'plan_id', 'title', 'outcome', 'reason', 'created_at', 'updated_at'],
  orderBy: 'created_at DESC, id DESC',
  hasUpdatedAt: true,
  parseListFilter(query, startParamIndex) {
    const range = parseDateRangeFilter(query, 'created_at', startParamIndex);
    if (!range.ok) {
      return { ok: false, status: 400, code: 'INVALID_QUERY', message: range.message };
    }
    return { ok: true, extraWhere: range.clauses, params: range.params };
  },
  async parseCreate(body, db, userId) {
    if (!isNonEmptyString(body.title, 200)) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_INPUT',
        message: '결정 제목을 1자 이상 200자 이하로 입력해 주세요.',
      };
    }
    if (typeof body.outcome !== 'string' || !DECISION_OUTCOMES.has(body.outcome)) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_INPUT',
        message: '결정 결과(outcome)는 approved, rejected, cancelled 중 하나여야 합니다.',
      };
    }
    const reason = parseOptionalText(body.reason, 1000);
    if (!reason.valid) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_INPUT',
        message: '사유 형식이 올바르지 않습니다.',
      };
    }
    const planCheck = await verifyOwnedPlanId(db, body.plan_id, userId);
    if (!planCheck.valid) {
      return {
        ok: false,
        status: planCheck.status,
        code: planCheck.code,
        message: planCheck.message,
      };
    }

    return {
      ok: true,
      columns: ['plan_id', 'title', 'outcome', 'reason'],
      values: [planCheck.planId, body.title.trim(), body.outcome, reason.value],
    };
  },
  parsePatch(body) {
    const assignments: string[] = [];
    const values: unknown[] = [];

    if (body.title !== undefined) {
      if (!isNonEmptyString(body.title, 200)) {
        return {
          ok: false,
          status: 400,
          code: 'INVALID_INPUT',
          message: '결정 제목을 1자 이상 200자 이하로 입력해 주세요.',
        };
      }
      values.push(body.title.trim());
      assignments.push(`title = $${values.length}`);
    }

    if (body.outcome !== undefined) {
      if (typeof body.outcome !== 'string' || !DECISION_OUTCOMES.has(body.outcome)) {
        return {
          ok: false,
          status: 400,
          code: 'INVALID_INPUT',
          message: '결정 결과(outcome)는 approved, rejected, cancelled 중 하나여야 합니다.',
        };
      }
      values.push(body.outcome);
      assignments.push(`outcome = $${values.length}`);
    }

    if (body.reason !== undefined) {
      const reason = parseOptionalText(body.reason, 1000);
      if (!reason.valid) {
        return {
          ok: false,
          status: 400,
          code: 'INVALID_INPUT',
          message: '사유 형식이 올바르지 않습니다.',
        };
      }
      values.push(reason.value);
      assignments.push(`reason = $${values.length}`);
    }

    if (assignments.length === 0) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_INPUT',
        message: '수정할 항목을 하나 이상 입력해 주세요.',
      };
    }

    return { ok: true, assignments, values };
  },
};

const logsConfig: ResourceConfig = {
  table: 'action_logs',
  columns: ['id', 'plan_id', 'intent', 'status', 'summary', 'created_at'],
  orderBy: 'created_at DESC, id DESC',
  hasUpdatedAt: false,
  parseListFilter(query, startParamIndex) {
    const range = parseDateRangeFilter(query, 'created_at', startParamIndex);
    if (!range.ok) {
      return { ok: false, status: 400, code: 'INVALID_QUERY', message: range.message };
    }
    return { ok: true, extraWhere: range.clauses, params: range.params };
  },
  async parseCreate(body, db, userId) {
    if (!isNonEmptyString(body.intent, 100)) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_INPUT',
        message: '명령 의도(intent)를 입력해 주세요.',
      };
    }
    if (typeof body.status !== 'string' || !LOG_STATUSES.has(body.status)) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_INPUT',
        message: '실행 상태(status)는 completed, failed, rejected 중 하나여야 합니다.',
      };
    }
    if (!isNonEmptyString(body.summary, 1000)) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_INPUT',
        message: '실행 요약(summary)을 입력해 주세요.',
      };
    }
    const planCheck = await verifyOwnedPlanId(db, body.plan_id, userId);
    if (!planCheck.valid) {
      return {
        ok: false,
        status: planCheck.status,
        code: planCheck.code,
        message: planCheck.message,
      };
    }

    return {
      ok: true,
      columns: ['plan_id', 'intent', 'status', 'summary'],
      values: [planCheck.planId, body.intent.trim(), body.status, body.summary.trim()],
    };
  },
  parsePatch(body) {
    if (!isNonEmptyString(body.summary, 1000)) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_INPUT',
        message: '수정할 실행 요약(summary)을 1자 이상 1000자 이하로 입력해 주세요.',
      };
    }
    return {
      ok: true,
      assignments: ['summary = $1'],
      values: [body.summary.trim()],
    };
  },
};

export function createTasksRouter(getDb: () => QueryExecutor, sseHub?: SseHub): Router {
  return createResourceRouter(getDb, tasksConfig, sseHub);
}

export function createMemosRouter(getDb: () => QueryExecutor, sseHub?: SseHub): Router {
  return createResourceRouter(getDb, memosConfig, sseHub);
}

export function createEventsRouter(getDb: () => QueryExecutor, sseHub?: SseHub): Router {
  return createResourceRouter(getDb, eventsConfig, sseHub);
}

export function createDecisionsRouter(getDb: () => QueryExecutor, sseHub?: SseHub): Router {
  const router = Router();

  // /:id 보다 먼저 /kpt-draft 를 등록해 ID 파싱과 충돌하지 않도록 합니다.
  router.get('/kpt-draft', requireAuth, async (req: AuthenticatedRequest, res) => {
    const userId = req.user?.id;
    if (!userId) {
      sendApiError(res, 401, 'UNAUTHORIZED', '로그인이 필요합니다. 먼저 로그인해 주세요.');
      return;
    }

    try {
      const db = getDb();
      const now = new Date();
      const cutoff = new Date(now.getTime() - SEVEN_DAYS_MS);
      const fromIso = cutoff.toISOString();
      const toIso = now.toISOString();

      const [decisionsRes, logsRes] = await Promise.all([
        db.query<KptDecisionRow>(
          `SELECT id, title, outcome, reason, created_at
           FROM decisions
           WHERE user_id = $1 AND created_at >= $2 AND created_at <= $3
           ORDER BY created_at DESC, id DESC`,
          [userId, fromIso, toIso],
        ),
        db.query<KptActionLogRow>(
          `SELECT id, intent, status, summary, created_at
           FROM action_logs
           WHERE user_id = $1 AND created_at >= $2 AND created_at <= $3
           ORDER BY created_at DESC, id DESC`,
          [userId, fromIso, toIso],
        ),
      ]);

      const draft = buildRuleBasedKptDraft({
        decisions: decisionsRes.rows,
        actionLogs: logsRes.rows,
        now,
      });

      res.status(200).json(draft);
    } catch (error) {
      handleRouteError(res, error);
    }
  });

  router.use('/', createResourceRouter(getDb, decisionsConfig, sseHub));
  return router;
}

export function createLogsRouter(getDb: () => QueryExecutor, sseHub?: SseHub): Router {
  return createResourceRouter(getDb, logsConfig, sseHub);
}
