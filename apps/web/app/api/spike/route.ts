// Proxy that streams the API SSE body straight through (no buffering).
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const upstream = await fetch(`${process.env.API_URL ?? 'http://localhost:3001'}/spike/stream`, {
    headers: { accept: 'text/event-stream' },
    signal: req.signal,
    cache: 'no-store',
  });
  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    },
  });
}
