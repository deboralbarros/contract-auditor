import { AiError, AiUnavailableError } from './ai.errors';
import { AiGateway } from './ai.gateway';
import { AiRuntimeConfig } from './ai.config';
import { AiProvider, AiRequest } from './ai.provider';

const request: AiRequest = { task: 'ASK', question: 'q', facts: { contract: { code: 'C', category: 'X', regional: 'SUL' }, summary: [], clauses: [], openExceptions: [] } };
const config = (o: Partial<AiRuntimeConfig> = {}): AiRuntimeConfig => ({ mode: 'mock', apiKey: undefined, model: 'm', mockLatencyMs: 0, mockFailure: 'none', firstChunkTimeoutMs: 200, totalTimeoutMs: 1000, maxAttempts: 2, backoffMs: 1, breakerThreshold: 2, breakerCooldownMs: 60_000, ...o });

/** Provider whose behaviour per attempt is scripted. */
const scripted = (steps: (() => AsyncIterable<string>)[]): AiProvider & { calls: number } => {
  const p = { mode: 'mock' as const, model: 'm', calls: 0, generate() { return steps[Math.min(p.calls++, steps.length - 1)](); } };
  return p;
};
async function* chunks(...c: string[]) { for (const x of c) yield x; }
async function* failing(err: Error, before: string[] = []) { for (const x of before) yield x; throw err; }
async function* hanging(signal?: AbortSignal) { await new Promise((_, rej) => signal?.addEventListener('abort', () => rej(new Error('aborted')))); yield 'never'; }

const collect = async (g: AiGateway) => { const out: string[] = []; for await (const e of g.stream(request)) out.push(e.type === 'chunk' ? e.text : '<reset>'); return out; };

describe('AiGateway', () => {
  it('streams chunks on success', async () => {
    const g = new AiGateway(scripted([() => chunks('a', 'b')]), config());
    expect(await collect(g)).toEqual(['a', 'b']);
  });

  it('retries a retriable failure and then succeeds', async () => {
    const p = scripted([() => failing(new AiError('boom')), () => chunks('ok')]);
    expect(await collect(new AiGateway(p, config()))).toEqual(['ok']);
    expect(p.calls).toBe(2);
  });

  it('after a mid-stream failure emits reset so the consumer discards partial text', async () => {
    const p = scripted([() => failing(new AiError('boom'), ['par', 'tial']), () => chunks('full')]);
    expect(await collect(new AiGateway(p, config()))).toEqual(['par', 'tial', '<reset>', 'full']);
  });

  it('does not retry a non-retriable failure (blocked, not configured)', async () => {
    const p = scripted([() => failing(new AiError('blocked', { retriable: false }))]);
    await expect(collect(new AiGateway(p, config({ maxAttempts: 5 })))).rejects.toBeInstanceOf(AiUnavailableError);
    expect(p.calls).toBe(1);
  });

  it('gives up with AiUnavailableError after the attempts are exhausted', async () => {
    const p = scripted([() => failing(new AiError('boom'))]);
    await expect(collect(new AiGateway(p, config({ maxAttempts: 3 })))).rejects.toBeInstanceOf(AiUnavailableError);
    expect(p.calls).toBe(3);
  });

  it('times out a provider that never answers, aborting its request', async () => {
    let aborted = false;
    const p: AiProvider = { mode: 'mock', model: 'm', generate: (_r, o) => { o?.signal?.addEventListener('abort', () => (aborted = true)); return hanging(o?.signal); } };
    const started = Date.now();
    await expect(collect(new AiGateway(p, config({ firstChunkTimeoutMs: 50, maxAttempts: 1 })))).rejects.toBeInstanceOf(AiUnavailableError);
    expect(Date.now() - started).toBeLessThan(500);
    expect(aborted).toBe(true);
  });

  it('opens the circuit after repeated failures and then fails fast without calling the provider', async () => {
    const p = scripted([() => failing(new AiError('boom'))]);
    const g = new AiGateway(p, config({ maxAttempts: 1, breakerThreshold: 2 }));
    await expect(collect(g)).rejects.toBeInstanceOf(AiUnavailableError);
    await expect(collect(g)).rejects.toBeInstanceOf(AiUnavailableError);
    expect(g.circuit).toBe('open');
    const calls = p.calls;
    await expect(collect(g)).rejects.toBeInstanceOf(AiUnavailableError);
    expect(p.calls).toBe(calls); // fail-fast: no new provider call
  });

  it('complete() joins chunks and discards reset text', async () => {
    const p = scripted([() => failing(new AiError('boom'), ['x']), () => chunks('hello ', 'world')]);
    expect(await new AiGateway(p, config()).complete(request)).toBe('hello world');
  });

  it('a caller abort is not counted as a provider failure', async () => {
    const p = scripted([() => hanging()]);
    const g = new AiGateway(p, config({ firstChunkTimeoutMs: 5000 }));
    const ac = new AbortController();
    const run = (async () => { for await (const _ of g.stream(request, ac.signal)) { /* drain */ } })();
    setTimeout(() => ac.abort(), 20);
    await expect(run).rejects.toBeDefined();
    expect(g.circuit).toBe('closed');
  });
});
