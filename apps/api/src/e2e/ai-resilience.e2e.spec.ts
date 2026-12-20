import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomInt, randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../app.module';
import { configureApp } from '../app.setup';
import { hashPassword } from '../auth/password';
import { segmentClauses } from '../core/parsing/clauses';
import { Role } from '../generated/audit/client';
import { AuditDb } from '../infra/audit-db';
import { AI_CONFIG, AiRuntimeConfig } from '../modules/ai/ai.config';
import { AiProvider, AI_PROVIDER } from '../modules/ai/ai.provider';
import { GeminiAiProvider } from '../modules/ai/gemini-ai.provider';
import { MockAiProvider } from '../modules/ai/mock-ai.provider';

/**
 * The AI is allowed to fail in every way a provider can. These tests prove that when it does:
 *  - the financial data route is byte-for-byte unaffected and is never made to wait;
 *  - the draft stream still ends normally, with the deterministic template marked "Gerado sem IA";
 *  - the app keeps serving every other route.
 */
const run = randomUUID().slice(0, 8);
const CODE = `E2E-${run}-AI`;
const PW = 'pw-test-123';
const NIL = '00000000-0000-4000-8000-000000000000';

const baseConfig = (o: Partial<AiRuntimeConfig> = {}): AiRuntimeConfig => ({
  mode: 'mock', apiKey: undefined, model: 'm', mockLatencyMs: 0, mockFailure: 'none',
  firstChunkTimeoutMs: 1000, totalTimeoutMs: 5000, maxAttempts: 1, backoffMs: 1, breakerThreshold: 3, breakerCooldownMs: 60_000, ...o,
});

const apps: INestApplication[] = [];
async function makeApp(provider: AiProvider, cfg: Partial<AiRuntimeConfig> = {}) {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(AI_PROVIDER).useValue(provider).overrideProvider(AI_CONFIG).useValue(baseConfig(cfg)).compile();
  const app = mod.createNestApplication();
  configureApp(app);
  await app.init();
  apps.push(app);
  return { app, api: () => request(app.getHttpServer()) };
}

type SseEvent = { event: string; data: Record<string, unknown> };
const parseSse = (raw: string): SseEvent[] =>
  raw.split('\n\n').map((b) => b.trim()).filter(Boolean).map((b) => ({ event: /^event: (.*)$/m.exec(b)?.[1] ?? 'message', data: JSON.parse(/^data: (.*)$/m.exec(b)?.[1] ?? 'null') }));
const sseText = (res: request.Test) => res.buffer(true).parse((r, cb) => { let d = ''; r.setEncoding('utf8'); r.on('data', (c: string) => (d += c)); r.on('end', () => cb(null, d)); });

let db: AuditDb;
let ex: { id: string };
const tokens: Record<string, string> = {};
const userIds: string[] = [];
const auth = (who: string) => ({ Authorization: `Bearer ${tokens[who]}` });

async function newException() {
  return db.auditException.create({
    data: { contractCode: CODE, regional: 'SUL', category: 'LIMPEZA', ruleCode: 'PRICE_MISMATCH', severity: 'HIGH', boletimId: bulletinId, lineIds: [lineId], title: 'Preço cobrado acima da LPU vigente', summary: 'Item I1: cobrado R$ 6,00, vigente R$ 5,00.', impactCents: 100000, calcMemory: [{ label: 'Preço cobrado', value: 'R$ 6,00' }, { label: 'Preço vigente', value: 'R$ 5,00' }], clauseTopic: 'PRICE', dedupeKey: `${run}:${randomUUID()}` },
  });
}
const bulletinId = randomInt(1e8, 2e9);
const lineId = randomInt(1e8, 2e9);

beforeAll(async () => {
  const boot = await makeApp(new MockAiProvider());
  db = boot.app.get(AuditDb);
  const doc = 'CLÁUSULA QUARTA – DOS PREÇOS. Item I1 a R$ 5,00 por unidade.';
  await db.contract.create({
    data: {
      code: CODE, category: 'LIMPEZA', regional: 'SUL', startDate: new Date('2024-03-01'), effectiveEnd: new Date('2026-02-28'), ceilingCents: 100000000, addendaCents: 0,
      measurements: { create: [{ boletimId: bulletinId, itemCode: 'I1', executionDate: new Date('2025-10-10'), approvalDate: new Date('2025-10-15'), qty: 1000, slaPct: 98.5 }] },
      invoices: { create: [{ lineId, docNo: 'D1', boletimRef: bulletinId, linkedBoletimId: bulletinId, linkMatch: 'EXPLICIT', type: 'FATURA', issueDate: new Date('2025-11-03'), qty: 1000, unitCents: 600, totalCents: 600000, signedCents: 600000 }] },
      documents: { create: [{ id: randomInt(1e8, 2e9), type: 'CONTRATO_ORIGINAL', fileName: 'c.pdf', uploadedAt: new Date('2024-03-04'), content: doc, contentHash: 'h', clauses: segmentClauses(doc) as never }] },
    },
  });
  ex = await newException();
  const mk = async (key: string, role: Role, regional: string | null) => {
    const u = await db.user.create({ data: { email: `${key.toLowerCase()}-${run}@e2e.local`, name: key, passwordHash: hashPassword(PW), role, regional } });
    userIds.push(u.id);
    tokens[key] = (await boot.api().post('/auth/login').send({ email: u.email, password: PW }).expect(200)).body.accessToken;
  };
  await mk('auditor', 'REGIONAL_AUDITOR', 'SUL');
  await mk('manager', 'REGIONAL_MANAGER', 'SUL');
  await mk('neManager', 'REGIONAL_MANAGER', 'NORDESTE');
  await mk('corporate', 'CORPORATE_AUDITOR', null);
});

afterAll(async () => {
  await db.auditLog.deleteMany({ where: { actorId: { in: userIds } } });
  await db.contract.delete({ where: { code: CODE } });
  await db.user.deleteMany({ where: { id: { in: userIds } } });
  await Promise.all(apps.map((a) => a.close()));
});

const failing: [string, () => AiProvider, Partial<AiRuntimeConfig>][] = [
  ['mock provider throws', () => new MockAiProvider({ latencyMs: 0, failure: 'error' }), {}],
  ['mock provider fails mid-stream', () => new MockAiProvider({ latencyMs: 0, failure: 'midstream' }), { maxAttempts: 2 }],
  ['provider never answers (timeout)', () => new MockAiProvider({ latencyMs: 0, failure: 'timeout' }), { firstChunkTimeoutMs: 300 }],
  ['Gemini returns HTTP 500', () => new GeminiAiProvider({ apiKey: 'AIzaFAKE', model: 'm', fetchImpl: async () => new Response('boom', { status: 500 }) }), { maxAttempts: 2 }],
  ['Gemini returns HTTP 401 (bad key)', () => new GeminiAiProvider({ apiKey: 'AIzaFAKE', model: 'm', fetchImpl: async () => new Response('no', { status: 401 }) }), {}],
  ['Gemini network error', () => new GeminiAiProvider({ apiKey: 'AIzaFAKE', model: 'm', fetchImpl: async () => { throw new TypeError('fetch failed'); } }), {}],
  ['Gemini not configured (no key)', () => new GeminiAiProvider({ apiKey: undefined, model: 'm' }), {}],
  ['Gemini returns garbage', () => new GeminiAiProvider({ apiKey: 'AIzaFAKE', model: 'm', fetchImpl: async () => new Response('data: {oops\n\n') }), {}],
];

describe.each(failing)('AI failure: %s', (_name, makeProvider, cfg) => {
  let h: Awaited<ReturnType<typeof makeApp>>;
  beforeAll(async () => (h = await makeApp(makeProvider(), cfg)));

  it('financial data is identical before and after the failed AI call', async () => {
    const before = await h.api().get(`/exceptions/${ex.id}`).set(auth('auditor')).expect(200);
    expect(before.body.financials).toMatchObject({ ceilingCents: 100000000, consumedCents: 600000 });
    expect(before.body.financials.lines).toHaveLength(1);
    expect(before.body.calcMemory).toHaveLength(2);
    expect(before.body.clause).toMatchObject({ title: 'DOS PREÇOS' });

    await sseText(h.api().get(`/exceptions/${ex.id}/draft/stream`).set(auth('auditor'))).expect(200);

    const after = await h.api().get(`/exceptions/${ex.id}`).set(auth('auditor')).expect(200);
    expect(after.body).toEqual(before.body);
  });

  it('the stream still ends normally with the deterministic template marked "Gerado sem IA"', async () => {
    const res = await sseText(h.api().get(`/exceptions/${ex.id}/draft/stream`).set(auth('auditor'))).expect(200);
    const events = parseSse(res.body);
    const types = events.map((e) => e.event);
    expect(types[types.length - 1]).toBe('done');
    expect(types).toContain('fallback');
    const done = events[events.length - 1].data;
    expect(done).toMatchObject({ status: 'FALLBACK', generatedByAi: false, label: 'Gerado sem IA' });
    expect(String(done.content).split('\n')[0]).toContain('GERADO SEM IA');
    expect(done.content).toContain('R$ 6,00'); // the template is still useful: calculation memory...
    expect(done.content).toContain('«CLÁUSULA QUARTA – DOS PREÇOS. Item I1 a R$ 5,00 por unidade.»'); // ...and the literal clause
    expect(JSON.stringify(events)).not.toContain('AIzaFAKE');
  });

  it('keeps serving everything else: draft is stored as FALLBACK, Q&A degrades to 503 (not 500), data and health are fine', async () => {
    await sseText(h.api().get(`/exceptions/${ex.id}/draft/stream`).set(auth('auditor'))).expect(200);
    const draft = await h.api().get(`/exceptions/${ex.id}/draft`).set(auth('auditor')).expect(200);
    expect(draft.body).toMatchObject({ status: 'FALLBACK', generatedByAi: false, label: 'Gerado sem IA' });

    const ask = await h.api().post(`/contracts/${CODE}/ask`).set(auth('auditor')).send({ question: 'Qual é o preço do item I1?' });
    expect(ask.status).toBe(503);
    expect(JSON.stringify(ask.body)).not.toContain('AIzaFAKE');

    await h.api().get(`/exceptions/${ex.id}`).set(auth('auditor')).expect(200);
    await h.api().get(`/exceptions?contractCode=${CODE}`).set(auth('auditor')).expect(200);
    await h.api().get(`/contracts/${CODE}/timeline`).set(auth('auditor')).expect(200);
    await h.api().get('/health').expect(200);
  });
});

describe('the data route never waits for the AI', () => {
  it('while a provider hangs (until its timeout), the financial data answers immediately', async () => {
    const h = await makeApp(new MockAiProvider({ latencyMs: 0, failure: 'timeout' }), { firstChunkTimeoutMs: 1500 });
    let streamDone = false;
    const stream = sseText(h.api().get(`/exceptions/${ex.id}/draft/stream`).set(auth('auditor'))).then((r) => ((streamDone = true), r));
    await new Promise((r) => setTimeout(r, 100)); // the stream is now hung on the provider

    const t = Date.now();
    const res = await h.api().get(`/exceptions/${ex.id}`).set(auth('auditor')).expect(200);
    const ms = Date.now() - t;

    expect(res.body.financials.consumedCents).toBe(600000);
    expect(ms).toBeLessThan(500);
    expect(streamDone).toBe(false); // proves the AI call was still pending while the data came back
    const events = parseSse((await stream).body);
    expect(events[events.length - 1]).toMatchObject({ event: 'done', data: { status: 'FALLBACK', generatedByAi: false } });
  });

  it('simulates ~5-6 s of AI latency (default mock) without delaying the data', async () => {
    const h = await makeApp(new MockAiProvider({ latencyMs: 5500, failure: 'none' }), { firstChunkTimeoutMs: 8000, totalTimeoutMs: 20000 });
    const started = Date.now();
    let streamDone = false;
    const stream = sseText(h.api().get(`/exceptions/${ex.id}/draft/stream`).set(auth('manager'))).then((r) => ((streamDone = true), r));
    await new Promise((r) => setTimeout(r, 200));

    const t = Date.now();
    await h.api().get(`/exceptions/${ex.id}`).set(auth('manager')).expect(200);
    expect(Date.now() - t).toBeLessThan(500);
    expect(streamDone).toBe(false);

    const events = parseSse((await stream).body);
    const elapsed = Date.now() - started;
    expect(elapsed).toBeGreaterThanOrEqual(5000);
    expect(elapsed).toBeLessThan(8000);
    expect(events.filter((e) => e.event === 'chunk').length).toBeGreaterThan(10); // real streaming, not one blob
    expect(events[events.length - 1].data).toMatchObject({ status: 'READY', generatedByAi: true, label: null });
  }, 20_000);
});

describe('circuit breaker: a dead provider is not hammered, and the user still gets a draft', () => {
  it('after repeated failures the provider is no longer called, yet every stream ends in FALLBACK', async () => {
    const provider = new MockAiProvider({ latencyMs: 0, failure: 'error' });
    const spy = jest.spyOn(provider, 'generate');
    const h = await makeApp(provider, { maxAttempts: 1, breakerThreshold: 3 });
    const fresh = await newException(); // no cached draft: every stream must go to the provider (or fall back)
    for (let i = 0; i < 6; i++) {
      const events = parseSse((await sseText(h.api().get(`/exceptions/${fresh.id}/draft/stream`).set(auth('auditor'))).expect(200)).body);
      expect(events[events.length - 1].data).toMatchObject({ status: 'FALLBACK', generatedByAi: false });
    }
    expect(spy).toHaveBeenCalledTimes(3); // calls 4..6 failed fast
  });
});

describe('healthy AI: streaming, caching and human approval', () => {
  let h: Awaited<ReturnType<typeof makeApp>>;
  let provider: MockAiProvider;
  let spy: jest.SpyInstance;
  let freshEx: { id: string };
  beforeAll(async () => {
    provider = new MockAiProvider({ latencyMs: 0, failure: 'none' });
    spy = jest.spyOn(provider, 'generate');
    h = await makeApp(provider);
    freshEx = await newException();
  });

  const stream = async (id: string, who = 'auditor') => parseSse((await sseText(h.api().get(`/exceptions/${id}/draft/stream`).set(auth(who))).expect(200)).body);

  it('streams chunks and ends READY; a second stream with the same facts is served from the stored draft', async () => {
    const first = await stream(freshEx.id);
    expect(first[0]).toMatchObject({ event: 'status', data: { state: 'GENERATING', mode: 'mock' } });
    expect(first[first.length - 1].data).toMatchObject({ status: 'READY', generatedByAi: true });
    const calls = spy.mock.calls.length;
    const second = await stream(freshEx.id);
    expect(second[0].data).toMatchObject({ state: 'CACHED' });
    expect(spy.mock.calls.length).toBe(calls); // no model call
    expect(await db.aiDraft.count({ where: { exceptionId: freshEx.id } })).toBe(1);
  });

  it('?force=true ignores the stored AI draft, creates a new one and keeps the previous one as history', async () => {
    const ex = await newException();
    const forced = async (id: string, query = '?force=true') => parseSse((await sseText(h.api().get(`/exceptions/${id}/draft/stream${query}`).set(auth('auditor'))).expect(200)).body);
    const first = await stream(ex.id);
    const firstId = first[first.length - 1].data.draftId;
    const calls = spy.mock.calls.length;

    const again = await forced(ex.id);
    expect(again[0].data).toMatchObject({ state: 'GENERATING' }); // not CACHED
    expect(spy.mock.calls.length).toBe(calls + 1); // the model really ran again
    const last = again[again.length - 1].data;
    expect(last).toMatchObject({ status: 'READY', generatedByAi: true });
    expect(last.draftId).not.toBe(firstId);
    const rows = await db.aiDraft.findMany({ where: { exceptionId: ex.id }, orderBy: { createdAt: 'asc' } });
    expect(rows.map((r) => r.id)).toEqual([firstId, last.draftId]); // history preserved
    expect(rows.every((r) => r.status === 'READY')).toBe(true);

    // without the parameter (or with force=false) the newest AI draft is reused again
    expect((await stream(ex.id))[0].data).toMatchObject({ state: 'CACHED' });
    expect((await forced(ex.id, '?force=false'))[0].data).toMatchObject({ state: 'CACHED' });
    await h.api().get(`/exceptions/${ex.id}/draft/stream?force=talvez`).set(auth('auditor')).expect(400);
  });

  it('a forced draft is still only a draft: nothing is approved until a manager does it', async () => {
    const ex = await newException();
    await stream(ex.id);
    const forced = parseSse((await sseText(h.api().get(`/exceptions/${ex.id}/draft/stream?force=true`).set(auth('auditor'))).expect(200)).body);
    expect(forced[forced.length - 1].data.status).toBe('READY');
    expect(await db.aiDraft.count({ where: { exceptionId: ex.id, status: 'APPROVED' } })).toBe(0);
    await h.api().post(`/exceptions/${ex.id}/draft/approve`).set(auth('auditor')).send({ draftId: forced[forced.length - 1].data.draftId }).expect(403);
  });

  it('a stored draft is only reused by the same model: another model generates its own', async () => {
    const other = Object.assign(new MockAiProvider(), { model: 'another-model' });
    const h2 = await makeApp(other);
    const events = parseSse((await sseText(h2.api().get(`/exceptions/${freshEx.id}/draft/stream`).set(auth('auditor'))).expect(200)).body);
    expect(events[0].data).toMatchObject({ state: 'GENERATING', model: 'another-model' }); // not CACHED from the first model
  });

  it('approval: auditors and corporate cannot (403), another regional gets 404, a manager can (once)', async () => {
    const draftId = (await h.api().get(`/exceptions/${freshEx.id}/draft`).set(auth('manager')).expect(200)).body.id;
    const approve = (who: string, id = freshEx.id, body: object = { draftId }) => h.api().post(`/exceptions/${id}/draft/approve`).set(auth(who)).send(body);

    await approve('auditor').expect(403);
    await approve('corporate').expect(403);
    await approve('neManager').expect(404);
    await approve('manager', freshEx.id, { draftId: NIL }).expect(404);
    expect((await db.aiDraft.findUniqueOrThrow({ where: { id: draftId } })).status).toBe('READY'); // nothing changed

    const ok = await approve('manager', freshEx.id, { draftId, content: 'Texto final revisado pelo gestor, com ajustes.' }).expect(200);
    expect(ok.body).toMatchObject({ status: 'APPROVED', edited: true, approvedBy: 'manager', generatedByAi: true, content: 'Texto final revisado pelo gestor, com ajustes.' });
    await approve('manager').expect(409);
  });

  it('a fallback draft can be approved and keeps its "Gerado sem IA" label', async () => {
    const failingApp = await makeApp(new MockAiProvider({ latencyMs: 0, failure: 'error' }));
    const e = await newException();
    await sseText(failingApp.api().get(`/exceptions/${e.id}/draft/stream`).set(auth('manager'))).expect(200);
    const draftId = (await failingApp.api().get(`/exceptions/${e.id}/draft`).set(auth('manager')).expect(200)).body.id;
    const ok = await failingApp.api().post(`/exceptions/${e.id}/draft/approve`).set(auth('manager')).send({ draftId }).expect(200);
    expect(ok.body).toMatchObject({ status: 'APPROVED', generatedByAi: false, label: 'Gerado sem IA', edited: false });
  });

  it('5 parallel approvals: exactly one wins, the others get 409', async () => {
    const e = await newException();
    await stream(e.id, 'manager');
    const draftId = (await h.api().get(`/exceptions/${e.id}/draft`).set(auth('manager')).expect(200)).body.id;
    const res = await Promise.all(Array.from({ length: 5 }, () => h.api().post(`/exceptions/${e.id}/draft/approve`).set(auth('manager')).send({ draftId })));
    expect(res.map((r) => r.status).sort()).toEqual([200, 409, 409, 409, 409]);
  });

  it('a draft still being generated cannot be approved', async () => {
    const e = await newException();
    const d = await db.aiDraft.create({ data: { exceptionId: e.id, status: 'GENERATING' } });
    await h.api().post(`/exceptions/${e.id}/draft/approve`).set(auth('manager')).send({ draftId: d.id }).expect(409);
  });

  it('isolation and auth on the draft routes: 401 without token or for a user that does not exist, 404 for another regional', async () => {
    await h.api().get(`/exceptions/${freshEx.id}/draft/stream`).expect(401);
    await h.api().get(`/exceptions/${freshEx.id}/draft`).expect(401);
    await h.api().post(`/exceptions/${freshEx.id}/draft/approve`).send({ draftId: NIL }).expect(401);
    const guest = await h.app.get(require('@nestjs/jwt').JwtService).signAsync({ sub: randomUUID(), email: 'g@e2e.local', name: 'g', role: 'REGIONAL_MANAGER', regional: 'SUL' });
    for (const [m, p, b] of [['get', `/exceptions/${freshEx.id}/draft/stream`, null], ['get', `/exceptions/${freshEx.id}/draft`, null], ['post', `/exceptions/${freshEx.id}/draft/approve`, { draftId: NIL }]] as const) {
      let r = h.api()[m](p).set('Authorization', `Bearer ${guest}`);
      if (b) r = r.send(b);
      await r.expect(401);
    }
    await h.api().get(`/exceptions/${freshEx.id}/draft/stream`).set(auth('neManager')).expect(404);
    await h.api().get(`/exceptions/${freshEx.id}/draft`).set(auth('neManager')).expect(404);
    const missing = await h.api().get(`/exceptions/${NIL}/draft/stream`).set(auth('neManager')).expect(404);
    const other = await h.api().get(`/exceptions/${freshEx.id}/draft/stream`).set(auth('neManager')).expect(404);
    expect(other.body).toEqual(missing.body);
  });
});
