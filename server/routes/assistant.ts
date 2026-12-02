import crypto from 'node:crypto';
import { Router } from 'express';
import type { QueryExecutor } from '../db/index.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { sendApiError } from '../utils/auth.js';
import { interpretCommand, type PlanRiskLevel, type PlanStatus, type PlanStep } from '../utils/interpreter.js';
import type { SseDataAction, SseHub } from '../utils/sseHub.js';
import { handleRouteError } from '../utils/validation.js';

interface StoredPlanRow {
  id: string;
  user_id: number;
  intent: string;
  slots: Record<string, unknown> | null;
  steps: PlanStep[] | null;
  requires_approval: boolean;
  risk_level: PlanRiskLevel;
  status: PlanStatus;
}

interface ExecutionOutcome {
  resource: 'tasks' | 'memos' | 'events';
  action: SseDataAction;
  item_id: number;
  item?: Record<string, unknown>;
  summary: string;
  reply_text: string;
}

async function runApprovedPlan(
  db: QueryExecutor,
  userId: number,
  plan: StoredPlanRow,
): Promise<
  | { ok: true; outcome: ExecutionOutcome }
  | { ok: false; status: number; code: string; message: string; logSummary: string }
> {
  const slots = plan.slots ?? {};

  switch (plan.intent) {
    case 'create_task': {
      const title = typeof slots.title === 'string' ? slots.title.trim() : '';
      const dueDate = typeof slots.due_date === 'string' ? slots.due_date : null;
      if (!title) {
        return {
          ok: false,
          status: 400,
          code: 'INVALID_INPUT',
          message: '할 일 제목이 누락되어 실행할 수 없습니다.',
          logSummary: '할 일 생성 실패: 제목 누락',
        };
      }
      const inserted = await db.query<{ id: number; title: string }>(
        `INSERT INTO tasks (user_id, title, completed, due_date)
         VALUES ($1, $2, false, $3)
         RETURNING id, title, completed, due_date, created_at, updated_at`,
        [userId, title, dueDate],
      );
      const item = inserted.rows[0];
      return {
        ok: true,
        outcome: {
          resource: 'tasks',
          action: 'created',
          item_id: item.id,
          item,
          summary: `[실행 전: 없음 → 실행 후: 생성] 할 일 '${title}'`,
          reply_text: `'${title}' 할 일이 추가되었습니다.`,
        },
      };
    }

    case 'complete_task': {
      const targetTitle =
        typeof slots.target_title === 'string' ? slots.target_title.trim() : '';
      const candidates = await db.query<{ id: number; title: string }>(
        'SELECT id, title FROM tasks WHERE user_id = $1 ORDER BY created_at DESC, id DESC',
        [userId],
      );
      const match = candidates.rows.find((row) =>
        row.title.toLowerCase().includes(targetTitle.toLowerCase()),
      );
      if (!match) {
        return {
          ok: false,
          status: 404,
          code: 'NOT_FOUND',
          message: `'${targetTitle}'에 해당하는 할 일을 찾을 수 없습니다.`,
          logSummary: `할 일 완료 실패: '${targetTitle}' 미발견`,
        };
      }
      const updated = await db.query<{ id: number; title: string }>(
        `UPDATE tasks SET completed = true, updated_at = NOW()
         WHERE id = $1 AND user_id = $2
         RETURNING id, title, completed, due_date, created_at, updated_at`,
        [match.id, userId],
      );
      return {
        ok: true,
        outcome: {
          resource: 'tasks',
          action: 'updated',
          item_id: match.id,
          item: updated.rows[0],
          summary: `[실행 전: 미완료 → 실행 후: 완료] 할 일 '${match.title}'`,
          reply_text: `'${match.title}' 할 일을 완료 처리했습니다.`,
        },
      };
    }

    case 'delete_task': {
      const targetTitle =
        typeof slots.target_title === 'string' ? slots.target_title.trim() : '';
      const candidates = await db.query<{ id: number; title: string }>(
        'SELECT id, title FROM tasks WHERE user_id = $1 ORDER BY created_at DESC, id DESC',
        [userId],
      );
      const match = candidates.rows.find((row) =>
        row.title.toLowerCase().includes(targetTitle.toLowerCase()),
      );
      if (!match) {
        return {
          ok: false,
          status: 404,
          code: 'NOT_FOUND',
          message: `'${targetTitle}'에 해당하는 할 일을 찾을 수 없습니다.`,
          logSummary: `할 일 삭제 실패: '${targetTitle}' 미발견`,
        };
      }
      await db.query('DELETE FROM tasks WHERE id = $1 AND user_id = $2', [match.id, userId]);
      return {
        ok: true,
        outcome: {
          resource: 'tasks',
          action: 'deleted',
          item_id: match.id,
          summary: `[실행 전: 존재 → 실행 후: 삭제] 할 일 '${match.title}'`,
          reply_text: `'${match.title}' 할 일을 삭제했습니다.`,
        },
      };
    }

    case 'create_memo': {
      const content = typeof slots.content === 'string' ? slots.content.trim() : '';
      const title = typeof slots.title === 'string' ? slots.title.trim() : null;
      if (!content || content.length > 500) {
        return {
          ok: false,
          status: 400,
          code: 'INVALID_INPUT',
          message: '메모 내용은 1자 이상 500자 이하로 입력해 주세요.',
          logSummary: '메모 저장 실패: 길이 조건 위반',
        };
      }
      const inserted = await db.query<{ id: number }>(
        `INSERT INTO memos (user_id, title, content)
         VALUES ($1, $2, $3)
         RETURNING id, title, content, created_at, updated_at`,
        [userId, title, content],
      );
      const item = inserted.rows[0];
      return {
        ok: true,
        outcome: {
          resource: 'memos',
          action: 'created',
          item_id: item.id,
          item,
          summary: `[실행 전: 없음 → 실행 후: 생성] 메모 (${content.slice(0, 30)}${content.length > 30 ? '…' : ''})`,
          reply_text: '메모가 저장되었습니다.',
        },
      };
    }

    case 'delete_memo': {
      const targetTitle =
        typeof slots.target_title === 'string' ? slots.target_title.trim() : '';
      const candidates = await db.query<{ id: number; title: string | null; content: string }>(
        'SELECT id, title, content FROM memos WHERE user_id = $1 ORDER BY created_at DESC, id DESC',
        [userId],
      );
      const match = candidates.rows.find(
        (row) =>
          (row.title && row.title.toLowerCase().includes(targetTitle.toLowerCase())) ||
          row.content.toLowerCase().includes(targetTitle.toLowerCase()),
      );
      if (!match) {
        return {
          ok: false,
          status: 404,
          code: 'NOT_FOUND',
          message: `'${targetTitle}'에 해당하는 메모를 찾을 수 없습니다.`,
          logSummary: `메모 삭제 실패: '${targetTitle}' 미발견`,
        };
      }
      await db.query('DELETE FROM memos WHERE id = $1 AND user_id = $2', [match.id, userId]);
      return {
        ok: true,
        outcome: {
          resource: 'memos',
          action: 'deleted',
          item_id: match.id,
          summary: `[실행 전: 존재 → 실행 후: 삭제] 메모 '${match.title ?? targetTitle}'`,
          reply_text: '요청하신 메모를 삭제했습니다.',
        },
      };
    }

    case 'create_event': {
      const title = typeof slots.title === 'string' ? slots.title.trim() : '';
      const startAt = typeof slots.start_at === 'string' ? slots.start_at : '';
      const endAt = typeof slots.end_at === 'string' ? slots.end_at : '';
      if (!title || !startAt || !endAt) {
        return {
          ok: false,
          status: 400,
          code: 'INVALID_INPUT',
          message: '일정 제목 또는 시간이 누락되어 실행할 수 없습니다.',
          logSummary: '일정 등록 실패: 필수 정보 누락',
        };
      }
      const inserted = await db.query<{ id: number; title: string }>(
        `INSERT INTO events (user_id, title, start_at, end_at, description)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, title, start_at, end_at, description, created_at, updated_at`,
        [userId, title, startAt, endAt, null],
      );
      const item = inserted.rows[0];
      return {
        ok: true,
        outcome: {
          resource: 'events',
          action: 'created',
          item_id: item.id,
          item,
          summary: `[실행 전: 없음 → 실행 후: 생성] 일정 '${title}'`,
          reply_text: `'${title}' 일정이 등록되었습니다.`,
        },
      };
    }

    case 'delete_event': {
      const targetTitle =
        typeof slots.target_title === 'string' ? slots.target_title.trim() : '';
      const candidates = await db.query<{ id: number; title: string }>(
        'SELECT id, title FROM events WHERE user_id = $1 ORDER BY start_at ASC, id ASC',
        [userId],
      );
      const match = candidates.rows.find((row) =>
        row.title.toLowerCase().includes(targetTitle.toLowerCase()),
      );
      if (!match) {
        return {
          ok: false,
          status: 404,
          code: 'NOT_FOUND',
          message: `'${targetTitle}'에 해당하는 일정을 찾을 수 없습니다.`,
          logSummary: `일정 삭제 실패: '${targetTitle}' 미발견`,
        };
      }
      await db.query('DELETE FROM events WHERE id = $1 AND user_id = $2', [match.id, userId]);
      return {
        ok: true,
        outcome: {
          resource: 'events',
          action: 'deleted',
          item_id: match.id,
          summary: `[실행 전: 존재 → 실행 후: 삭제] 일정 '${match.title}'`,
          reply_text: `'${match.title}' 일정을 삭제했습니다.`,
        },
      };
    }

    default:
      return {
        ok: false,
        status: 400,
        code: 'INVALID_INPUT',
        message: '현재 실행할 수 없는 명령 유형입니다.',
        logSummary: `실행 미지원 의도: ${plan.intent}`,
      };
  }
}

export function createAssistantRouter(
  getDb: () => QueryExecutor,
  sseHub?: SseHub,
): Router {
  const router = Router();
  router.use(requireAuth);

  router.post('/interpret', async (req: AuthenticatedRequest, res) => {
    const userId = req.user?.id;
    if (!userId) {
      sendApiError(res, 401, 'UNAUTHORIZED', '로그인이 필요합니다. 먼저 로그인해 주세요.');
      return;
    }

    const rawText = req.body?.text;
    const contextPlanId = req.body?.context_plan_id;

    if (typeof rawText !== 'string' || rawText.trim().length === 0) {
      sendApiError(res, 400, 'INVALID_INPUT', '명령 내용을 입력해 주세요.');
      return;
    }

    try {
      const db = getDb();
      let combinedText = rawText.trim();

      if (contextPlanId !== undefined && contextPlanId !== null && contextPlanId !== '') {
        if (typeof contextPlanId !== 'string') {
          sendApiError(res, 400, 'INVALID_INPUT', '이전 계획 ID 형식이 올바르지 않습니다.');
          return;
        }
        const prev = await db.query<{
          id: string;
          slots: { raw_text?: string; title?: string; date?: string; target_type?: string } | null;
        }>('SELECT id, slots FROM plans WHERE id = $1 AND user_id = $2', [contextPlanId, userId]);
        if (prev.rows.length === 0) {
          sendApiError(res, 404, 'NOT_FOUND', '이전 질문 계획을 찾을 수 없습니다.');
          return;
        }
        const slots = prev.rows[0].slots;
        const hasConcreteContext = Boolean(slots?.title || slots?.date || slots?.target_type);
        if (hasConcreteContext && typeof slots?.raw_text === 'string' && slots.raw_text.trim()) {
          combinedText = `${slots.raw_text.trim()} ${combinedText}`;
        }
      }

      const planId = `plan_${crypto.randomUUID()}`;
      const outcome = interpretCommand(combinedText, planId);

      if (outcome.kind === 'error') {
        sendApiError(res, outcome.status, outcome.code, outcome.message);
        return;
      }

      const { plan, reply_text, question } = outcome;
      await db.query(
        `INSERT INTO plans (id, user_id, intent, slots, steps, requires_approval, risk_level, status)
         VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6, $7, $8)`,
        [
          plan.id,
          userId,
          plan.intent,
          JSON.stringify(plan.slots),
          JSON.stringify(plan.steps),
          plan.requires_approval,
          plan.risk_level,
          plan.status,
        ],
      );

      res.status(200).json({
        plan,
        reply_text,
        ...(question ? { question } : {}),
      });
      sseHub?.emitPlanCreated(userId, plan);
    } catch (error) {
      handleRouteError(res, error);
    }
  });

  router.post('/execute', async (req: AuthenticatedRequest, res) => {
    const userId = req.user?.id;
    if (!userId) {
      sendApiError(res, 401, 'UNAUTHORIZED', '로그인이 필요합니다. 먼저 로그인해 주세요.');
      return;
    }

    const planId = req.body?.plan_id;
    const approved = req.body?.approved;
    const action = req.body?.action;

    if (typeof planId !== 'string' || planId.trim().length === 0) {
      sendApiError(res, 400, 'INVALID_INPUT', '실행할 계획 ID를 입력해 주세요.');
      return;
    }

    const isExplicitReject = approved === false && action === 'reject';
    if (approved !== true && !isExplicitReject) {
      sendApiError(res, 400, 'APPROVAL_REQUIRED', '승인이 확인된 계획만 실행할 수 있습니다.');
      return;
    }

    try {
      const db = getDb();
      const planRes = await db.query<StoredPlanRow>(
        `SELECT id, user_id, intent, slots, steps, requires_approval, risk_level, status
         FROM plans WHERE id = $1 AND user_id = $2`,
        [planId.trim(), userId],
      );

      if (planRes.rows.length === 0) {
        sendApiError(res, 404, 'NOT_FOUND', '요청하신 계획을 찾을 수 없습니다.');
        return;
      }

      const plan = planRes.rows[0];
      if (plan.status !== 'awaiting_approval' || !plan.requires_approval) {
        sendApiError(
          res,
          409,
          'INVALID_PLAN_STATE',
          '이미 처리되었거나 승인이 필요한 대기 상태가 아닙니다.',
        );
        return;
      }

      // 거절: 데이터 변경 없이 거절 로그만 남기고 rejected 전이
      if (isExplicitReject) {
        await db.query(
          'UPDATE plans SET status = $1, updated_at = NOW() WHERE id = $2 AND user_id = $3',
          ['rejected', plan.id, userId],
        );

        const rejectSummary = `[실행 전: 승인 대기 → 실행 후: 거절(미실행)] ${plan.intent}`;
        const rejectLog = await db.query<{ id: number }>(
          `INSERT INTO action_logs (user_id, plan_id, intent, status, summary)
           VALUES ($1, $2, $3, 'rejected', $4) RETURNING id`,
          [userId, plan.id, plan.intent, rejectSummary],
        );
        const rejectDecision = await db.query<{ id: number }>(
          `INSERT INTO decisions (user_id, plan_id, title, outcome, reason)
           VALUES ($1, $2, $3, 'rejected', $4) RETURNING id`,
          [userId, plan.id, plan.intent, '사용자가 계획 카드에서 거절을 선택했습니다.'],
        );

        const rejectedPlan = {
          id: plan.id,
          intent: plan.intent,
          slots: plan.slots ?? {},
          steps: plan.steps ?? [],
          requires_approval: plan.requires_approval,
          risk_level: plan.risk_level,
          status: 'rejected' as const,
        };
        sseHub?.emitPlanUpdated(userId, rejectedPlan);
        sseHub?.emitDataChanged(userId, 'logs', 'created', rejectLog.rows[0].id);
        sseHub?.emitDataChanged(userId, 'decisions', 'created', rejectDecision.rows[0].id);

        res.status(200).json({
          plan: rejectedPlan,
          result: null,
          reply_text: '요청하신 계획을 거절하여 실행하지 않았습니다.',
        });
        return;
      }

      // 승인 후 실행: executing 전이 -> 데이터 변경 -> completed/failed + action_logs/decisions 기록
      await db.query(
        'UPDATE plans SET status = $1, updated_at = NOW() WHERE id = $2 AND user_id = $3',
        ['executing', plan.id, userId],
      );

      const execution = await runApprovedPlan(db, userId, plan);
      if (!execution.ok) {
        await db.query(
          'UPDATE plans SET status = $1, updated_at = NOW() WHERE id = $2 AND user_id = $3',
          ['failed', plan.id, userId],
        );
        const failLog = await db.query<{ id: number }>(
          `INSERT INTO action_logs (user_id, plan_id, intent, status, summary)
           VALUES ($1, $2, $3, 'failed', $4) RETURNING id`,
          [userId, plan.id, plan.intent, execution.logSummary],
        );
        sseHub?.emitPlanUpdated(userId, {
          id: plan.id,
          intent: plan.intent,
          slots: plan.slots ?? {},
          steps: plan.steps ?? [],
          requires_approval: plan.requires_approval,
          risk_level: plan.risk_level,
          status: 'failed',
        });
        sseHub?.emitDataChanged(userId, 'logs', 'created', failLog.rows[0].id);
        sendApiError(res, execution.status, execution.code, execution.message);
        return;
      }

      await db.query(
        'UPDATE plans SET status = $1, updated_at = NOW() WHERE id = $2 AND user_id = $3',
        ['completed', plan.id, userId],
      );
      const okLog = await db.query<{ id: number }>(
        `INSERT INTO action_logs (user_id, plan_id, intent, status, summary)
         VALUES ($1, $2, $3, 'completed', $4) RETURNING id`,
        [userId, plan.id, plan.intent, execution.outcome.summary],
      );
      const okDecision = await db.query<{ id: number }>(
        `INSERT INTO decisions (user_id, plan_id, title, outcome, reason)
         VALUES ($1, $2, $3, 'approved', $4) RETURNING id`,
        [userId, plan.id, plan.intent, execution.outcome.summary],
      );

      const completedPlan = {
        id: plan.id,
        intent: plan.intent,
        slots: plan.slots ?? {},
        steps: plan.steps ?? [],
        requires_approval: plan.requires_approval,
        risk_level: plan.risk_level,
        status: 'completed' as const,
      };
      sseHub?.emitPlanUpdated(userId, completedPlan);
      sseHub?.emitDataChanged(
        userId,
        execution.outcome.resource,
        execution.outcome.action,
        execution.outcome.item_id,
      );
      sseHub?.emitDataChanged(userId, 'logs', 'created', okLog.rows[0].id);
      sseHub?.emitDataChanged(userId, 'decisions', 'created', okDecision.rows[0].id);

      res.status(200).json({
        plan: completedPlan,
        result: {
          resource: execution.outcome.resource,
          item_id: execution.outcome.item_id,
          ...(execution.outcome.item ? { item: execution.outcome.item } : {}),
        },
        reply_text: execution.outcome.reply_text,
      });
    } catch (error) {
      handleRouteError(res, error);
    }
  });

  return router;
}
