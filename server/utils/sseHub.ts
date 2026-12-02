import type { Response } from 'express';
import type { AssistantPlan } from './interpreter.js';

export type SseResourceName = 'tasks' | 'memos' | 'events' | 'logs' | 'decisions';
export type SseDataAction = 'created' | 'updated' | 'deleted';

export interface DataChangedPayload {
  resource: SseResourceName;
  action: SseDataAction;
  item_id: number | string;
  updated_at: string;
}

export interface PlanEventPayload {
  plan: AssistantPlan;
}

type SseEventName = 'plan.created' | 'plan.updated' | 'data.changed';

interface SseClient {
  userId: number;
  res: Response;
  expMs?: number;
  heartbeatTimer: ReturnType<typeof setInterval>;
}

const HEARTBEAT_INTERVAL_MS = 25000;
const RETRY_MS = 3000;

/**
 * 사용자(user_id)별 SSE 연결 채널을 격리 관리합니다.
 * 어떠한 경우에도 다른 user_id 연결로 이벤트를 전송하지 않습니다.
 */
export class SseHub {
  private readonly channels = new Map<number, Set<SseClient>>();

  addClient(userId: number, res: Response, expMs?: number): () => void {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    res.write(`retry: ${RETRY_MS}\n`);
    res.write(': connected\n\n');

    const heartbeatTimer = setInterval(() => {
      if (typeof expMs === 'number' && Date.now() >= expMs) {
        cleanup();
        if (!res.writableEnded) {
          res.end();
        }
        return;
      }
      if (!res.writableEnded) {
        res.write(': keep-alive\n\n');
      }
    }, HEARTBEAT_INTERVAL_MS);

    const client: SseClient = { userId, res, expMs, heartbeatTimer };

    let set = this.channels.get(userId);
    if (!set) {
      set = new Set<SseClient>();
      this.channels.set(userId, set);
    }
    set.add(client);

    const cleanup = () => {
      clearInterval(client.heartbeatTimer);
      const userSet = this.channels.get(userId);
      if (userSet) {
        userSet.delete(client);
        if (userSet.size === 0) {
          this.channels.delete(userId);
        }
      }
    };

    return cleanup;
  }

  private sendToUser(userId: number, eventName: SseEventName, payload: unknown): void {
    const userSet = this.channels.get(userId);
    if (!userSet || userSet.size === 0) {
      return;
    }

    const serialized = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const client of userSet) {
      // 이중 사용자 격리 검증: 동일 userId 채널에만 전송
      if (client.userId !== userId) {
        continue;
      }
      if (typeof client.expMs === 'number' && Date.now() >= client.expMs) {
        clearInterval(client.heartbeatTimer);
        userSet.delete(client);
        if (!client.res.writableEnded) {
          client.res.end();
        }
        continue;
      }
      if (!client.res.writableEnded) {
        client.res.write(serialized);
      }
    }
  }

  emitPlanCreated(userId: number, plan: AssistantPlan): void {
    this.sendToUser(userId, 'plan.created', { plan });
  }

  emitPlanUpdated(userId: number, plan: AssistantPlan): void {
    this.sendToUser(userId, 'plan.updated', { plan });
  }

  emitDataChanged(
    userId: number,
    resource: SseResourceName,
    action: SseDataAction,
    itemId: number | string,
  ): void {
    this.sendToUser(userId, 'data.changed', {
      resource,
      action,
      item_id: itemId,
      updated_at: new Date().toISOString(),
    } satisfies DataChangedPayload);
  }

  getClientCount(userId?: number): number {
    if (typeof userId === 'number') {
      return this.channels.get(userId)?.size ?? 0;
    }
    let total = 0;
    for (const set of this.channels.values()) {
      total += set.size;
    }
    return total;
  }

  closeAll(): void {
    for (const set of this.channels.values()) {
      for (const client of set) {
        clearInterval(client.heartbeatTimer);
        if (!client.res.writableEnded) {
          client.res.end();
        }
      }
    }
    this.channels.clear();
  }
}
