'use server';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { API_URL, TOKEN_COOKIE } from '@/lib/api';

export async function login(_prev: { error?: string } | undefined, form: FormData): Promise<{ error?: string }> {
  const res = await fetch(`${API_URL}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: String(form.get('email') ?? ''), password: String(form.get('password') ?? '') }),
    cache: 'no-store',
  }).catch(() => null);
  if (!res) return { error: 'API indisponível. Tente novamente em instantes.' };
  if (res.status === 401) return { error: 'E-mail ou senha inválidos.' };
  if (!res.ok) return { error: 'Não foi possível entrar.' };
  const { accessToken } = (await res.json()) as { accessToken: string };
  (await cookies()).set(TOKEN_COOKIE, accessToken, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 60 * 60 * 8 });
  redirect('/exceptions');
}

export async function logout() {
  (await cookies()).delete(TOKEN_COOKIE);
  redirect('/login');
}
