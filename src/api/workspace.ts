import type {
  ActionLogItem,
  DecisionItem,
  DecisionOutcome,
  EventItem,
  ExecutePlanResponse,
  InterpretResponse,
  KptDraft,
  MemoItem,
  TaskItem,
  WeatherData,
} from '../types/assistant';
import { requestJson } from './client';

export function interpretCommandApi(
  text: string,
  contextPlanId?: string | null,
): Promise<InterpretResponse> {
  return requestJson<InterpretResponse>('/api/assistant/interpret', {
    method: 'POST',
    body: JSON.stringify({
      text,
      ...(contextPlanId ? { context_plan_id: contextPlanId } : {}),
    }),
  });
}

export function executePlanApi(
  planId: string,
  approved: boolean,
  action?: 'reject',
): Promise<ExecutePlanResponse> {
  return requestJson<ExecutePlanResponse>('/api/assistant/execute', {
    method: 'POST',
    body: JSON.stringify({
      plan_id: planId,
      approved,
      ...(action ? { action } : {}),
    }),
  });
}

export async function listActionLogs(): Promise<ActionLogItem[]> {
  const data = await requestJson<{ items: ActionLogItem[] }>('/api/logs', { method: 'GET' });
  return data.items;
}

export function fetchWeather(city: string): Promise<WeatherData> {
  return requestJson<WeatherData>(`/api/weather?city=${encodeURIComponent(city)}`, {
    method: 'GET',
  });
}

export async function listTasks(): Promise<TaskItem[]> {
  const data = await requestJson<{ items: TaskItem[] }>('/api/tasks', { method: 'GET' });
  return data.items;
}

export async function createTask(title: string, dueDate?: string | null): Promise<TaskItem> {
  const data = await requestJson<{ item: TaskItem }>('/api/tasks', {
    method: 'POST',
    body: JSON.stringify({ title, ...(dueDate ? { due_date: dueDate } : {}) }),
  });
  return data.item;
}

export async function updateTask(
  id: number,
  patch: { title?: string; completed?: boolean; due_date?: string | null },
): Promise<TaskItem> {
  const data = await requestJson<{ item: TaskItem }>(`/api/tasks/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return data.item;
}

export async function deleteTask(id: number): Promise<void> {
  await requestJson<{ ok: boolean }>(`/api/tasks/${id}`, { method: 'DELETE' });
}

export async function listMemos(): Promise<MemoItem[]> {
  const data = await requestJson<{ items: MemoItem[] }>('/api/memos', { method: 'GET' });
  return data.items;
}

export async function createMemo(content: string, title?: string | null): Promise<MemoItem> {
  const data = await requestJson<{ item: MemoItem }>('/api/memos', {
    method: 'POST',
    body: JSON.stringify({ content, ...(title ? { title } : {}) }),
  });
  return data.item;
}

export async function updateMemo(
  id: number,
  patch: { title?: string | null; content?: string },
): Promise<MemoItem> {
  const data = await requestJson<{ item: MemoItem }>(`/api/memos/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return data.item;
}

export async function deleteMemo(id: number): Promise<void> {
  await requestJson<{ ok: boolean }>(`/api/memos/${id}`, { method: 'DELETE' });
}

export async function listEvents(): Promise<EventItem[]> {
  const data = await requestJson<{ items: EventItem[] }>('/api/events', { method: 'GET' });
  return data.items;
}

export async function createEvent(input: {
  title: string;
  start_at: string;
  end_at: string;
  description?: string | null;
}): Promise<EventItem> {
  const data = await requestJson<{ item: EventItem }>('/api/events', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return data.item;
}

export async function updateEvent(
  id: number,
  patch: { title?: string; start_at?: string; end_at?: string; description?: string | null },
): Promise<EventItem> {
  const data = await requestJson<{ item: EventItem }>(`/api/events/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return data.item;
}

export async function deleteEvent(id: number): Promise<void> {
  await requestJson<{ ok: boolean }>(`/api/events/${id}`, { method: 'DELETE' });
}

export async function listDecisions(): Promise<DecisionItem[]> {
  const data = await requestJson<{ items: DecisionItem[] }>('/api/decisions', { method: 'GET' });
  return data.items;
}

export async function createDecision(input: {
  title: string;
  outcome: DecisionOutcome;
  reason?: string | null;
  plan_id?: string | null;
}): Promise<DecisionItem> {
  const data = await requestJson<{ item: DecisionItem }>('/api/decisions', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return data.item;
}

export async function updateDecision(
  id: number,
  patch: {
    title?: string;
    outcome?: DecisionOutcome;
    reason?: string | null;
  },
): Promise<DecisionItem> {
  const data = await requestJson<{ item: DecisionItem }>(`/api/decisions/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return data.item;
}

export async function deleteDecision(id: number): Promise<void> {
  await requestJson<{ ok: boolean }>(`/api/decisions/${id}`, { method: 'DELETE' });
}

export function fetchKptDraft(): Promise<KptDraft> {
  return requestJson<KptDraft>('/api/decisions/kpt-draft', { method: 'GET' });
}
