import type { AuthUser } from '../types/auth';
import { ApiRequestError, requestJson } from './client';

export { ApiRequestError };

export async function fetchCurrentUser(): Promise<AuthUser> {
  const data = await requestJson<{ user: AuthUser }>('/api/auth/me', { method: 'GET' });
  return data.user;
}

export async function signupWithEmail(email: string, password: string): Promise<AuthUser> {
  const data = await requestJson<{ user: AuthUser }>('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  return data.user;
}

export async function loginWithEmail(email: string, password: string): Promise<AuthUser> {
  const data = await requestJson<{ user: AuthUser }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  return data.user;
}

export async function logoutSession(): Promise<void> {
  await requestJson<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
}
