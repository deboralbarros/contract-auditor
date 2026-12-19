import { API_URL, TOKEN_COOKIE } from '@/lib/api';
import { cookies } from 'next/headers';

/**
 * Browser -> Next -> API. The JWT lives in an httpOnly cookie, so client code never sees it; this proxy adds the
 * Bearer header (EventSource cannot) and streams the upstream body untouched, which keeps SSE real-time.
 * Only the resource trees the UI needs are reachable.
 */
export const dynamic = 'force-dynamic';
const ALLOWED = new Set(['exceptions', 'contracts']);

async function forward(req: Request, ctx: { params: Promise<{ path: string[] }> }): Promise<Response> {
  const { path } = await ctx.params;
  if (!ALLOWED.has(path[0])) return Response.json({ message: 'Recurso não encontrado' }, { status: 404 });
  const t = (await cookies()).get(TOKEN_COOKIE)?.value;
  if (!t) return Response.json({ message: 'Sessão ausente: entre novamente' }, { status: 401 });

  const url = new URL(req.url);
  const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
  const upstream = await fetch(`${API_URL}/${path.map(encodeURIComponent).join('/')}${url.search}`, {
    method: req.method,
    headers: { authorization: `Bearer ${t}`, accept: req.headers.get('accept') ?? 'application/json', ...(hasBody ? { 'content-type': 'application/json' } : {}) },
    body: hasBody ? await req.text() : undefined,
    signal: req.signal,
    cache: 'no-store',
  }).catch(() => null);
  if (!upstream) return Response.json({ message: 'API indisponível' }, { status: 502 });

  const type = upstream.headers.get('content-type') ?? 'application/json';
  const headers = new Headers({ 'content-type': type, 'cache-control': 'no-cache, no-transform' });
  if (type.includes('text/event-stream')) {
    headers.set('connection', 'keep-alive');
    headers.set('x-accel-buffering', 'no');
  }
  return new Response(upstream.body, { status: upstream.status, headers });
}

export { forward as GET, forward as POST };
