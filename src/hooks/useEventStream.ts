import { useEffect, useRef, useState } from 'react';
import type { AssistantPlan } from '../types/assistant';

export type SseConnectionState = 'disconnected' | 'connecting' | 'connected';

export interface SseDataChangedEvent {
  resource: 'tasks' | 'memos' | 'events' | 'logs' | 'decisions';
  action: 'created' | 'updated' | 'deleted';
  item_id: number | string;
  updated_at: string;
}

interface UseEventStreamOptions {
  enabled: boolean;
  onPlanCreated: (plan: AssistantPlan) => void;
  onPlanUpdated: (plan: AssistantPlan) => void;
  onDataChanged: (event: SseDataChangedEvent) => void;
  onAuthLost: () => void;
}

const RECONNECT_DELAY_MS = 3000;

export function useEventStream({
  enabled,
  onPlanCreated,
  onPlanUpdated,
  onDataChanged,
  onAuthLost,
}: UseEventStreamOptions): SseConnectionState {
  const [status, setStatus] = useState<SseConnectionState>('disconnected');

  const onPlanCreatedRef = useRef(onPlanCreated);
  const onPlanUpdatedRef = useRef(onPlanUpdated);
  const onDataChangedRef = useRef(onDataChanged);
  const onAuthLostRef = useRef(onAuthLost);

  onPlanCreatedRef.current = onPlanCreated;
  onPlanUpdatedRef.current = onPlanUpdated;
  onDataChangedRef.current = onDataChanged;
  onAuthLostRef.current = onAuthLost;

  useEffect(() => {
    if (!enabled) {
      setStatus('disconnected');
      return;
    }

    let disposed = false;
    let source: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const clearReconnectTimer = () => {
      if (reconnectTimer !== null) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
    };

    const connect = () => {
      if (disposed) return;
      clearReconnectTimer();
      setStatus('connecting');

      const es = new EventSource('/api/stream', { withCredentials: true });
      source = es;

      es.onopen = () => {
        if (!disposed) {
          setStatus('connected');
        }
      };

      es.addEventListener('plan.created', (rawEvent) => {
        try {
          const parsed = JSON.parse((rawEvent as MessageEvent<string>).data) as {
            plan?: AssistantPlan;
          };
          if (parsed.plan) {
            onPlanCreatedRef.current(parsed.plan);
          }
        } catch {
          // 잘못된 JSON 이벤트 무시
        }
      });

      es.addEventListener('plan.updated', (rawEvent) => {
        try {
          const parsed = JSON.parse((rawEvent as MessageEvent<string>).data) as {
            plan?: AssistantPlan;
          };
          if (parsed.plan) {
            onPlanUpdatedRef.current(parsed.plan);
          }
        } catch {
          // 잘못된 JSON 이벤트 무시
        }
      });

      es.addEventListener('data.changed', (rawEvent) => {
        try {
          const parsed = JSON.parse(
            (rawEvent as MessageEvent<string>).data,
          ) as SseDataChangedEvent;
          if (parsed.resource && parsed.action) {
            onDataChangedRef.current(parsed);
          }
        } catch {
          // 잘못된 JSON 이벤트 무시
        }
      });

      es.onerror = () => {
        es.close();
        if (source === es) {
          source = null;
        }
        if (disposed) return;

        setStatus('connecting');

        void fetch('/api/auth/me', { credentials: 'include' })
          .then((res) => {
            if (disposed) return;
            if (res.status === 401) {
              onAuthLostRef.current();
              return;
            }
            reconnectTimer = setTimeout(connect, RECONNECT_DELAY_MS);
          })
          .catch(() => {
            if (!disposed) {
              reconnectTimer = setTimeout(connect, RECONNECT_DELAY_MS);
            }
          });
      };
    };

    connect();

    return () => {
      disposed = true;
      clearReconnectTimer();
      if (source) {
        source.close();
        source = null;
      }
      setStatus('disconnected');
    };
  }, [enabled]);

  return status;
}
