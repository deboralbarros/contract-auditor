import { AiError, AiNotConfiguredError } from './ai.errors';
import { AiRequest } from './ai.provider';
import { GeminiAiProvider } from './gemini-ai.provider';

const KEY = 'AIzaSyFAKE-KEY-FOR-TESTS-ONLY-0000000000';
const request: AiRequest = { task: 'ASK', question: 'preço?', facts: { contract: { code: 'C', category: 'X', regional: 'SUL' }, summary: [], clauses: [], openExceptions: [] } };

const sse = (...events: object[]) => new Response(events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''), { status: 200, headers: { 'content-type': 'text/event-stream' } });
const text = (t: string) => ({ candidates: [{ content: { parts: [{ text: t }] } }] });
const collect = async (p: GeminiAiProvider) => { let out = ''; for await (const c of p.generate(request)) out += c; return out; };
/** `apiKey: null` means "no key configured" (an `undefined` default would silently re-apply KEY). */
const provider = (fetchImpl: typeof fetch, apiKey: string | null = KEY) => new GeminiAiProvider({ apiKey: apiKey ?? undefined, model: 'gemini-test', fetchImpl });

describe('GeminiAiProvider', () => {
  it('parses the SSE stream into text chunks', async () => {
    const p = provider(async () => sse(text('Olá, '), text('mundo')));
    expect(await collect(p)).toBe('Olá, mundo');
  });

  it('sends the key in a header, never in the URL, and the prompt facts in the body', async () => {
    const f = jest.fn(async (_url: unknown, _init?: RequestInit) => sse(text('ok')));
    await collect(provider(f as unknown as typeof fetch));
    const [url, init] = f.mock.calls[0];
    expect(String(url)).not.toContain(KEY);
    expect(String(url)).toContain('/models/gemini-test:streamGenerateContent?alt=sse');
    expect((init?.headers as Record<string, string>)['x-goog-api-key']).toBe(KEY);
    expect(String(init?.body)).toContain('<fatos>');
  });

  it('without a key it fails with a non-retriable error and never calls the network', async () => {
    const f = jest.fn();
    await expect(collect(provider(f as never, null))).rejects.toBeInstanceOf(AiNotConfiguredError);
    expect(f).not.toHaveBeenCalled();
    await expect(collect(provider(f as never, null))).rejects.toMatchObject({ retriable: false });
  });

  it.each([[429, true], [500, true], [503, true], [400, false], [401, false], [403, false]])('HTTP %i is retriable=%s', async (status, retriable) => {
    const p = provider(async () => new Response('{"error":"details that may echo things"}', { status }));
    await expect(collect(p)).rejects.toMatchObject({ retriable });
  });

  it('blocked prompt or answer is non-retriable', async () => {
    await expect(collect(provider(async () => sse({ promptFeedback: { blockReason: 'SAFETY' } })))).rejects.toMatchObject({ retriable: false });
    await expect(collect(provider(async () => sse({ candidates: [{ finishReason: 'SAFETY' }] })))).rejects.toMatchObject({ retriable: false });
  });

  it('an empty answer or malformed event is a failure, not an empty success', async () => {
    await expect(collect(provider(async () => sse({ candidates: [] })))).rejects.toBeInstanceOf(AiError);
    await expect(collect(provider(async () => new Response('data: {not json\n\n')))).rejects.toBeInstanceOf(AiError);
  });

  it('network errors become a generic AiError', async () => {
    await expect(collect(provider(async () => { throw new TypeError('fetch failed'); }))).rejects.toBeInstanceOf(AiError);
  });

  it('the API key never appears in any error message, even when the transport error echoes the URL', async () => {
    const leaky = async (url: unknown) => { throw new TypeError(`request to ${String(url)}?key=${KEY} failed`); };
    const errors: string[] = [];
    for (const f of [leaky, async () => new Response(`key=${KEY}`, { status: 500 }), async () => new Response(`key=${KEY}`, { status: 401 })]) {
      try { await collect(provider(f as unknown as typeof fetch)); } catch (e) { errors.push(`${(e as Error).message} ${JSON.stringify(e)}`); }
    }
    expect(errors).toHaveLength(3);
    for (const m of errors) expect(m).not.toContain(KEY);
  });
});
