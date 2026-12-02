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
import { ApiRequestError, requestJson } from './client';

const CLIENT_CITY_COORDS: Record<string, { name: string; query: string; lat: number; lon: number }> = {
  seoul: { name: '서울특별시', query: 'Seoul', lat: 37.566, lon: 126.9784 },
  서울: { name: '서울특별시', query: 'Seoul', lat: 37.566, lon: 126.9784 },
  busan: { name: '부산광역시', query: 'Busan', lat: 35.1796, lon: 129.0756 },
  부산: { name: '부산광역시', query: 'Busan', lat: 35.1796, lon: 129.0756 },
  incheon: { name: '인천광역시', query: 'Incheon', lat: 37.4563, lon: 126.7052 },
  인천: { name: '인천광역시', query: 'Incheon', lat: 37.4563, lon: 126.7052 },
  daegu: { name: '대구광역시', query: 'Daegu', lat: 35.8714, lon: 128.6014 },
  대구: { name: '대구광역시', query: 'Daegu', lat: 35.8714, lon: 128.6014 },
  daejeon: { name: '대전광역시', query: 'Daejeon', lat: 36.3504, lon: 127.3845 },
  대전: { name: '대전광역시', query: 'Daejeon', lat: 36.3504, lon: 127.3845 },
  gwangju: { name: '광주광역시', query: 'Gwangju', lat: 35.1595, lon: 126.8526 },
  광주: { name: '광주광역시', query: 'Gwangju', lat: 35.1595, lon: 126.8526 },
  jeju: { name: '제주시', query: 'Jeju', lat: 33.4996, lon: 126.5312 },
  제주: { name: '제주시', query: 'Jeju', lat: 33.4996, lon: 126.5312 },
};

function mapClientWmoCode(code: number): string {
  if (code === 0) return '맑음';
  if (code === 1) return '대체로 맑음';
  if (code === 2) return '구름 조금';
  if (code === 3) return '흐림';
  if (code === 45 || code === 48) return '안개';
  if (code >= 51 && code <= 57) return '이슬비';
  if (code >= 61 && code <= 67) return '비';
  if (code >= 71 && code <= 77) return '눈';
  if (code >= 80 && code <= 82) return '소나기';
  if (code === 85 || code === 86) return '눈보라';
  if (code >= 95 && code <= 99) return '뇌우';
  return '기상 정보';
}

async function fetchOpenMeteoDirectFallback(rawCity: string): Promise<WeatherData> {
  const key = rawCity.trim().toLowerCase();
  const preset = CLIENT_CITY_COORDS[key];
  const queryCity = preset?.query ?? rawCity.trim();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);

  try {
    let cityName = preset?.name ?? queryCity;
    let lat = preset?.lat;
    let lon = preset?.lon;

    if (lat === undefined || lon === undefined) {
      const geoRes = await fetch(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(queryCity)}&count=1&language=ko`,
        { signal: controller.signal },
      );
      if (!geoRes.ok) {
        throw new Error('지오코딩 실패');
      }
      const geo = (await geoRes.json()) as {
        results?: Array<{ name?: string; latitude?: number; longitude?: number }>;
      };
      const first = geo.results?.[0];
      if (!first || typeof first.latitude !== 'number' || typeof first.longitude !== 'number') {
        throw new Error('도시 미발견');
      }
      cityName = first.name?.trim() || queryCity;
      lat = first.latitude;
      lon = first.longitude;
    }

    const fcRes = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code`,
      { signal: controller.signal },
    );
    if (!fcRes.ok) {
      throw new Error('예보 실패');
    }
    const fc = (await fcRes.json()) as {
      current?: { time?: string; temperature_2m?: number; weather_code?: number };
    };
    if (
      !fc.current ||
      typeof fc.current.temperature_2m !== 'number' ||
      typeof fc.current.weather_code !== 'number'
    ) {
      throw new Error('예보 데이터 부족');
    }

    return {
      city: cityName,
      query_city: queryCity,
      temperature_c: fc.current.temperature_2m,
      weather_code: fc.current.weather_code,
      condition_text: mapClientWmoCode(fc.current.weather_code),
      observed_at: fc.current.time ? `${fc.current.time}:00Z` : new Date().toISOString(),
      cached: false,
    };
  } finally {
    clearTimeout(timer);
  }
}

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

export async function fetchWeather(city: string): Promise<WeatherData> {
  try {
    return await requestJson<WeatherData>(`/api/weather?city=${encodeURIComponent(city)}`, {
      method: 'GET',
    });
  } catch (error) {
    // Render 공유 IP 레이트리밋 등으로 서버 날씨 프록시가 503일 때 브라우저에서 Open-Meteo 직접 조회로 보완
    if (error instanceof ApiRequestError && error.status === 503) {
      try {
        return await fetchOpenMeteoDirectFallback(city);
      } catch {
        throw error;
      }
    }
    throw error;
  }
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
