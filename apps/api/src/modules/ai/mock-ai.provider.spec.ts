import { AiRequest } from './ai.provider';
import { MockAiProvider } from './mock-ai.provider';

const draft: AiRequest = { task: 'DRAFT', facts: { contract: { code: 'C', category: 'X', regional: 'SUL' }, exception: { ruleCode: 'R', title: 'T', summary: 'S', impactCents: 100 }, calcMemory: [], clause: null } };
const run = async (p: MockAiProvider) => { let out = ''; for await (const c of p.generate(draft)) out += c; return out; };

describe('MockAiProvider', () => {
  it('is deterministic and streams more than one chunk', async () => {
    const p = new MockAiProvider({ latencyMs: 0, failure: 'none' });
    const chunks: string[] = [];
    for await (const c of p.generate(draft)) chunks.push(c);
    expect(chunks.length).toBeGreaterThan(5);
    expect(await run(p)).toBe(await run(p));
  });
  it('simulates latency of roughly the configured total', async () => {
    const t = Date.now();
    await run(new MockAiProvider({ latencyMs: 300, failure: 'none' }));
    expect(Date.now() - t).toBeGreaterThanOrEqual(250);
  });
  it('injects failures: error, and mid-stream after partial output', async () => {
    await expect(run(new MockAiProvider({ latencyMs: 0, failure: 'error' }))).rejects.toThrow();
    const partial: string[] = [];
    await expect((async () => { for await (const c of new MockAiProvider({ latencyMs: 0, failure: 'midstream' }).generate(draft)) partial.push(c); })()).rejects.toThrow();
    expect(partial.length).toBeGreaterThan(0);
  });
});
