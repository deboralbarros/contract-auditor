import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

export const API_URL = process.env.API_URL ?? 'http://localhost:3001';
export const TOKEN_COOKIE = 'ca_token';

export type Role = 'REGIONAL_AUDITOR' | 'REGIONAL_MANAGER' | 'CORPORATE_AUDITOR';
export type Me = { id: string; email: string; name: string; role: Role; regional: string | null };

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export async function token(): Promise<string | undefined> {
  return (await cookies()).get(TOKEN_COOKIE)?.value;
}

/** Server-side call to the BFF API with the session token. A 401 sends the user to /login. */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const t = await token();
  if (!t) redirect('/login');
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    cache: 'no-store',
    headers: { ...init.headers, authorization: `Bearer ${t}`, accept: 'application/json' },
  });
  if (res.status === 401) redirect('/login');
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(res.status, typeof body.message === 'string' ? body.message : `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export const getMe = () => api<Me>('/auth/me');
