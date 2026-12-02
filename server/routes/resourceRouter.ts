import { Router } from 'express';
import type { QueryExecutor } from '../db/index.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { sendApiError } from '../utils/auth.js';
import type { SseHub, SseResourceName } from '../utils/sseHub.js';
import { handleRouteError, parsePositiveIntId } from '../utils/validation.js';

const NOT_FOUND_MESSAGE = '요청하신 항목을 찾을 수 없습니다.';

export type ValidationFailure = {
  ok: false;
  status: number;
  code: string;
  message: string;
};

export type ListFilterResult =
  | { ok: true; extraWhere: string[]; params: unknown[] }
  | ValidationFailure;

export type CreateMutationResult =
  | { ok: true; columns: string[]; values: unknown[] }
  | ValidationFailure;

export type PatchMutationResult =
  | { ok: true; assignments: string[]; values: unknown[] }
  | ValidationFailure;

export interface ResourceConfig {
  table: 'tasks' | 'memos' | 'events' | 'decisions' | 'action_logs';
  columns: readonly string[];
  orderBy: string;
  hasUpdatedAt: boolean;
  parseListFilter?: (query: Record<string, unknown>, startParamIndex: number) => ListFilterResult;
  parseCreate: (
    body: Record<string, unknown>,
    db: QueryExecutor,
    userId: number,
  ) => Promise<CreateMutationResult> | CreateMutationResult;
  parsePatch: (
    body: Record<string, unknown>,
    db: QueryExecutor,
    userId: number,
    itemId: number,
  ) => Promise<PatchMutationResult> | PatchMutationResult;
}

function mapTableToSseResource(table: ResourceConfig['table']): SseResourceName {
  return table === 'action_logs' ? 'logs' : table;
}

export function createResourceRouter(
  getDb: () => QueryExecutor,
  config: ResourceConfig,
  sseHub?: SseHub,
): Router {
  const router = Router();
  const selectColumns = config.columns.join(', ');
  const sseResource = mapTableToSseResource(config.table);

  router.use(requireAuth);

  router.get('/', async (req: AuthenticatedRequest, res) => {
    const userId = req.user?.id;
    if (!userId) {
      sendApiError(res, 401, 'UNAUTHORIZED', '로그인이 필요합니다. 먼저 로그인해 주세요.');
      return;
    }

    const params: unknown[] = [userId];
    const whereClauses = ['user_id = $1'];

    if (config.parseListFilter) {
      const filterResult = config.parseListFilter(req.query as Record<string, unknown>, 2);
      if (!filterResult.ok) {
        sendApiError(res, filterResult.status, filterResult.code, filterResult.message);
        return;
      }
      whereClauses.push(...filterResult.extraWhere);
      params.push(...filterResult.params);
    }

    try {
      const sql = `SELECT ${selectColumns} FROM ${config.table} WHERE ${whereClauses.join(' AND ')} ORDER BY ${config.orderBy}`;
      const result = await getDb().query(sql, params);
      res.status(200).json({ items: result.rows });
    } catch (error) {
      handleRouteError(res, error);
    }
  });

  router.get('/:id', async (req: AuthenticatedRequest, res) => {
    const userId = req.user?.id;
    if (!userId) {
      sendApiError(res, 401, 'UNAUTHORIZED', '로그인이 필요합니다. 먼저 로그인해 주세요.');
      return;
    }

    const itemId = parsePositiveIntId(req.params.id);
    if (!itemId) {
      sendApiError(res, 400, 'INVALID_INPUT', '올바른 항목 ID를 입력해 주세요.');
      return;
    }

    try {
      const sql = `SELECT ${selectColumns} FROM ${config.table} WHERE id = $1 AND user_id = $2`;
      const result = await getDb().query(sql, [itemId, userId]);
      if (result.rows.length === 0) {
        sendApiError(res, 404, 'NOT_FOUND', NOT_FOUND_MESSAGE);
        return;
      }
      res.status(200).json({ item: result.rows[0] });
    } catch (error) {
      handleRouteError(res, error);
    }
  });

  router.post('/', async (req: AuthenticatedRequest, res) => {
    const userId = req.user?.id;
    if (!userId) {
      sendApiError(res, 401, 'UNAUTHORIZED', '로그인이 필요합니다. 먼저 로그인해 주세요.');
      return;
    }

    try {
      const db = getDb();
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
        string,
        unknown
      >;
      const parsed = await config.parseCreate(body, db, userId);
      if (!parsed.ok) {
        sendApiError(res, parsed.status, parsed.code, parsed.message);
        return;
      }

      const columns = ['user_id', ...parsed.columns];
      const values = [userId, ...parsed.values];
      const placeholders = values.map((_, index) => `$${index + 1}`).join(', ');
      const sql = `INSERT INTO ${config.table} (${columns.join(', ')}) VALUES (${placeholders}) RETURNING ${selectColumns}`;

      const inserted = await db.query(sql, values);
      const createdItem = inserted.rows[0] as { id: number };
      sseHub?.emitDataChanged(userId, sseResource, 'created', createdItem.id);
      res.status(201).json({ item: createdItem });
    } catch (error) {
      handleRouteError(res, error);
    }
  });

  router.patch('/:id', async (req: AuthenticatedRequest, res) => {
    const userId = req.user?.id;
    if (!userId) {
      sendApiError(res, 401, 'UNAUTHORIZED', '로그인이 필요합니다. 먼저 로그인해 주세요.');
      return;
    }

    const itemId = parsePositiveIntId(req.params.id);
    if (!itemId) {
      sendApiError(res, 400, 'INVALID_INPUT', '올바른 항목 ID를 입력해 주세요.');
      return;
    }

    try {
      const db = getDb();
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
        string,
        unknown
      >;
      const parsed = await config.parsePatch(body, db, userId, itemId);
      if (!parsed.ok) {
        sendApiError(res, parsed.status, parsed.code, parsed.message);
        return;
      }

      const setClauses = [...parsed.assignments];
      if (config.hasUpdatedAt) {
        setClauses.push('updated_at = NOW()');
      }

      const idParamIndex = parsed.values.length + 1;
      const userParamIndex = parsed.values.length + 2;
      const sql = `UPDATE ${config.table} SET ${setClauses.join(', ')} WHERE id = $${idParamIndex} AND user_id = $${userParamIndex} RETURNING ${selectColumns}`;

      const updated = await db.query(sql, [...parsed.values, itemId, userId]);
      if (updated.rows.length === 0) {
        sendApiError(res, 404, 'NOT_FOUND', NOT_FOUND_MESSAGE);
        return;
      }
      sseHub?.emitDataChanged(userId, sseResource, 'updated', itemId);
      res.status(200).json({ item: updated.rows[0] });
    } catch (error) {
      handleRouteError(res, error);
    }
  });

  router.delete('/:id', async (req: AuthenticatedRequest, res) => {
    const userId = req.user?.id;
    if (!userId) {
      sendApiError(res, 401, 'UNAUTHORIZED', '로그인이 필요합니다. 먼저 로그인해 주세요.');
      return;
    }

    const itemId = parsePositiveIntId(req.params.id);
    if (!itemId) {
      sendApiError(res, 400, 'INVALID_INPUT', '올바른 항목 ID를 입력해 주세요.');
      return;
    }

    try {
      const sql = `DELETE FROM ${config.table} WHERE id = $1 AND user_id = $2 RETURNING id`;
      const deleted = await getDb().query<{ id: number }>(sql, [itemId, userId]);
      if (deleted.rows.length === 0) {
        sendApiError(res, 404, 'NOT_FOUND', NOT_FOUND_MESSAGE);
        return;
      }
      sseHub?.emitDataChanged(userId, sseResource, 'deleted', deleted.rows[0].id);
      res.status(200).json({ ok: true, deleted_id: deleted.rows[0].id });
    } catch (error) {
      handleRouteError(res, error);
    }
  });

  return router;
}
