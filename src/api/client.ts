import type { ApiErrorBody } from '../types/auth';

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
  }
}

export async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  const data = (await response.json().catch(() => ({}))) as T & ApiErrorBody;

  if (!response.ok) {
    const code = data.error?.code ?? 'UNKNOWN_ERROR';
    const message =
      data.error?.message ?? '요청 처리 중 문제가 발생했습니다. 잠시 후 다시 시도해 주세요.';
    throw new ApiRequestError(response.status, code, message);
  }

  return data;
}
