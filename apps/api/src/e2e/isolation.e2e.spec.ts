import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../app.module';
import { configureApp } from '../app.setup';
import { hashPassword } from '../auth/password';
import { segmentClauses } from '../core/parsing/clauses';
import { Role } from '../generated/audit/client';
import { AuditDb } from '../infra/audit-db';

/**
 * HTTP-level tenant isolation and RBAC for EVERY route. Self-contained: creates its own contracts, exceptions
 * and users (suffix `run`) and removes them afterwards, so the demo data is never touched.
 *
 * Contract of the API under test:
 *   401 no/invalid token | 403 role cannot do this (independent of the resource) |
 *   404 resource missing OR owned by another regional (indistinguishable) | 409/422 domain rules
 */
const run = randomUUID().slice(0, 8);
const SUL = `E2E-${run}-SUL`;
const NE = `E2E-${run}-NE`;
const SECRET = `SEGREDO-NORDESTE-${run}`;
const PW = 'pw-test-123';

let app: INestApplication;
let db: AuditDb;
const tokens: Record<string, string> = {};
const userIds: string[] = [];

const api = () => request(app.getHttpServer());
const as = (who: string) => ({ Authorization: `Bearer ${tokens[who]}` });
const NIL_UUID = '00000000-0000-4000-8000-000000000000';

async function makeUser(key: string, role: Role, regional: string | null) {
  const u = await db.user.create({ data: { email: `${key.toLowerCase()}-${run}@e2e.local`, name: key, passwordHash: hashPassword(PW), role, regional } });
  userIds.push(u.id);
  const res = await api().post('/auth/login').send({ email: u.email, password: PW }).expect(200);
  tokens[key] = res.body.accessToken;
}

async function makeContract(code: string, regional: string, docText: string) {
  await db.contract.create({
    data: {
      code, category: 'LIMPEZA', regional, startDate: new Date('2024-03-01'), originalEnd: new Date('2026-02-28'), effectiveEnd: new Date('2026-02-28'), ceilingCents: 100000000, addendaCents: 0,
      events: { create: [{ type: 'START', effectiveFrom: new Date('2024-03-01'), effectiveTo: new Date('2026-02-28'), title: 'Início da vigência', description: 'x', source: 't' }, { type: 'PRICE_CHANGE', effectiveFrom: new Date('2025-09-01'), title: 'Reajuste', description: 'y', source: 't' }] },
      prices: { create: [{ itemCode: 'I1', unitCents: 500, validFrom: new Date('2024-03-01'), validTo: new Date('2025-08-31'), addendumNo: 0 }, { itemCode: 'I1', unitCents: 560, validFrom: new Date('2025-09-01'), addendumNo: 1 }] },
      documents: { create: [{ id: Math.floor(Math.random() * 1e9), type: 'CONTRATO_ORIGINAL', fileName: `${code}.pdf`, uploadedAt: new Date('2024-03-04'), content: docText, contentHash: 'h', clauses: segmentClauses(docText) as never }] },
    },
  });
}

async function makeException(contractCode: string, regional: string) {
  return db.auditException.create({
    data: { contractCode, regional, category: 'LIMPEZA', ruleCode: 'PRICE_MISMATCH', severity: 'HIGH', title: 'Preço divergente', summary: 's', impactCents: 100, calcMemory: [{ label: 'a', value: 'b' }], clauseTopic: 'PRICE', dedupeKey: `${run}:${randomUUID()}` },
  });
}
const state = (id: string) => db.auditException.findUniqueOrThrow({ where: { id } });

let sulEx: { id: string };
let neEx: { id: string };

beforeAll(async () => {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = mod.createNestApplication();
  configureApp(app);
  await app.init();
  db = app.get(AuditDb);

  await makeContract(SUL, 'SUL', 'CLÁUSULA QUARTA – DOS PREÇOS. Item I1 a R$ 5,00.');
  await makeContract(NE, 'NORDESTE', `CLÁUSULA QUARTA – DOS PREÇOS. Item I1 a R$ 9,99. ${SECRET}`);
  sulEx = await makeException(SUL, 'SUL');
  neEx = await makeException(NE, 'NORDESTE');

  await makeUser('sulAuditor', 'REGIONAL_AUDITOR', 'SUL');
  await makeUser('sulManager', 'REGIONAL_MANAGER', 'SUL');
  await makeUser('neManager', 'REGIONAL_MANAGER', 'NORDESTE');
  await makeUser('corporate', 'CORPORATE_AUDITOR', null);
  await makeUser('orphan', 'REGIONAL_AUDITOR', null); // regional role without a regional: must see nothing
  // Valid signature, but the user does not exist (deleted, or the database was recreated after the token was issued).
  tokens.ghost = await app.get(JwtService).signAsync({ sub: randomUUID(), email: 'g@e2e.local', name: 'g', role: 'REGIONAL_MANAGER', regional: 'SUL' });
});

afterAll(async () => {
  await db.auditLog.deleteMany({ where: { actorId: { in: userIds } } });
  await db.contract.deleteMany({ where: { code: { in: [SUL, NE] } } }); // cascades exceptions, decisions, children
  await db.user.deleteMany({ where: { id: { in: userIds } } });
  await app.close();
});

/** Every route of the API with a valid body, used to assert 401/403 uniformly. */
const allRoutes = (): { name: string; method: 'get' | 'post'; path: string; body: object | null }[] => [
  { name: 'GET /exceptions', method: 'get', path: '/exceptions', body: null },
  { name: 'GET /exceptions/:id', method: 'get', path: `/exceptions/${NIL_UUID}`, body: null },
  { name: 'GET /contracts/:code/timeline', method: 'get', path: `/contracts/${SUL}/timeline`, body: null },
  { name: 'POST /exceptions/:id/decision', method: 'post', path: `/exceptions/${NIL_UUID}/decision`, body: { outcome: 'APPROVED' } },
  { name: 'POST /contracts/:code/ask', method: 'post', path: `/contracts/${SUL}/ask`, body: { question: 'qual o preço?' } },
];
function call(method: 'get' | 'post', path: string, who?: string, body?: object | null) {
  let r = api()[method](path);
  if (who) r = r.set(as(who));
  if (body) r = r.send(body);
  return r;
}

describe('authentication (401)', () => {
  it('every route rejects a missing token', async () => {
    for (const r of allRoutes()) await call(r.method, r.path, undefined, r.body).expect(401);
    await api().get('/auth/me').expect(401);
  });
  it('rejects a tampered token and a wrong password', async () => {
    await api().get('/exceptions').set('Authorization', `Bearer ${tokens.sulAuditor}x`).expect(401);
    await api().post('/auth/login').send({ email: `sulauditor-${run}@e2e.local`, password: 'wrong' }).expect(401);
    await api().post('/auth/login').send({ email: 'nobody@e2e.local', password: 'wrong' }).expect(401);
  });
  it('health is public', async () => api().get('/health').expect(200));
});

describe('the database is the authority over the token', () => {
  it('a validly signed token for a user that no longer exists is a 401 on every route (never a 500)', async () => {
    for (const r of allRoutes()) await call(r.method, r.path, 'ghost', r.body).expect(401);
    await api().get('/auth/me').set(as('ghost')).expect(401);
  });
  it('deciding with a token of a deleted user answers 401, not a foreign-key 500', async () => {
    const u = await makeUser('soonGone', 'REGIONAL_MANAGER', 'SUL');
    void u;
    await db.user.delete({ where: { id: userIds[userIds.length - 1] } });
    userIds.pop();
    await api().post(`/exceptions/${sulEx.id}/decision`).set(as('soonGone')).send({ outcome: 'APPROVED' }).expect(401);
    expect((await db.decision.count({ where: { exceptionId: sulEx.id } }))).toBe(0);
  });
  it('a role change takes effect immediately: a token issued to a manager stops approving once demoted', async () => {
    await makeUser('demoted', 'REGIONAL_MANAGER', 'SUL');
    const id = userIds[userIds.length - 1];
    await db.user.update({ where: { id }, data: { role: 'REGIONAL_AUDITOR' } });
    await api().post(`/exceptions/${sulEx.id}/decision`).set(as('demoted')).send({ outcome: 'APPROVED' }).expect(403);
  });
  it('a regional change takes effect immediately too', async () => {
    await makeUser('moved', 'REGIONAL_AUDITOR', 'SUL');
    const id = userIds[userIds.length - 1];
    await db.user.update({ where: { id }, data: { regional: 'NORDESTE' } });
    const res = await api().get('/exceptions?pageSize=100').set(as('moved')).expect(200);
    expect(res.body.items.every((e: { regional: string }) => e.regional === 'NORDESTE')).toBe(true);
  });
});

describe('GET /exceptions: scope is in the query', () => {
  it('a regional user only ever receives its own regional', async () => {
    const res = await api().get('/exceptions?pageSize=100').set(as('sulAuditor')).expect(200);
    expect(res.body.items.length).toBeGreaterThan(0);
    expect(res.body.items.every((e: { regional: string }) => e.regional === 'SUL')).toBe(true);
    const ids = res.body.items.map((e: { id: string }) => e.id);
    expect(ids).toContain(sulEx.id);
    expect(ids).not.toContain(neEx.id);
  });

  it('asking for another regional contract returns an empty page, not an error and not data', async () => {
    const res = await api().get(`/exceptions?contractCode=${NE}`).set(as('sulAuditor')).expect(200);
    expect(res.body).toMatchObject({ total: 0, items: [] });
  });

  it('cannot widen the scope through the query string', async () => {
    await api().get('/exceptions?regional=NORDESTE').set(as('sulAuditor')).expect(400); // unknown field rejected
    await api().get('/exceptions?status=OPEN&regional[$ne]=SUL').set(as('sulAuditor')).expect(400);
  });

  it('total and pagination are computed inside the scope', async () => {
    const all = await api().get('/exceptions?pageSize=100').set(as('sulAuditor')).expect(200);
    const page = await api().get('/exceptions?pageSize=1&page=1').set(as('sulAuditor')).expect(200);
    expect(page.body.items).toHaveLength(1);
    expect(page.body.total).toBe(all.body.total);
  });

  it('a different regional sees a different set; corporate sees both', async () => {
    const ne = await api().get(`/exceptions?contractCode=${NE}`).set(as('neManager')).expect(200);
    expect(ne.body.items.map((e: { id: string }) => e.id)).toEqual([neEx.id]);
    for (const code of [SUL, NE]) {
      const res = await api().get(`/exceptions?contractCode=${code}`).set(as('corporate')).expect(200);
      expect(res.body.total).toBe(1);
    }
  });

  it('a regional role without a regional fails closed (sees nothing)', async () => {
    const res = await api().get('/exceptions').set(as('orphan')).expect(200);
    expect(res.body).toMatchObject({ total: 0, items: [] });
  });

  it('issues the regional filter to the database (spy on the query)', async () => {
    const spy = jest.spyOn(db.auditException, 'findMany');
    await api().get('/exceptions').set(as('sulAuditor')).expect(200);
    expect(spy.mock.calls[0][0]?.where).toMatchObject({ regional: 'SUL' });
    spy.mockClear();
    await api().get('/exceptions').set(as('corporate')).expect(200);
    expect(spy.mock.calls[0][0]?.where).not.toHaveProperty('regional');
    spy.mockRestore();
  });
});

describe('GET /exceptions/:id', () => {
  it('own regional: 200 with calculation memory, literal clause and financials', async () => {
    const res = await api().get(`/exceptions/${sulEx.id}`).set(as('sulAuditor')).expect(200);
    expect(res.body).toMatchObject({ id: sulEx.id, regional: 'SUL', decision: null });
    expect(res.body.calcMemory).toEqual([{ label: 'a', value: 'b' }]);
    expect(res.body.clause).toMatchObject({ ref: 'CLÁUSULA QUARTA', title: 'DOS PREÇOS' });
    expect(res.body.clause.text).toContain('R$ 5,00');
    expect(res.body.financials).toMatchObject({ ceilingCents: 100000000, consumedCents: 0 });
  });

  it('another regional: 404, and the body is identical to a non-existent id (no existence leak)', async () => {
    const other = await api().get(`/exceptions/${neEx.id}`).set(as('sulAuditor')).expect(404);
    const missing = await api().get(`/exceptions/${NIL_UUID}`).set(as('sulAuditor')).expect(404);
    expect(other.body).toEqual(missing.body);
    expect(JSON.stringify(other.body)).not.toContain(SECRET);
  });

  it('all roles of the right regional can read; corporate reads any; orphan reads none', async () => {
    await api().get(`/exceptions/${sulEx.id}`).set(as('sulManager')).expect(200);
    await api().get(`/exceptions/${sulEx.id}`).set(as('corporate')).expect(200);
    await api().get(`/exceptions/${neEx.id}`).set(as('corporate')).expect(200);
    await api().get(`/exceptions/${sulEx.id}`).set(as('orphan')).expect(404);
  });

  it('malformed id is a 400', async () => api().get('/exceptions/not-a-uuid').set(as('sulAuditor')).expect(400));

  it('issues the regional filter to the database (spy on the query)', async () => {
    const spy = jest.spyOn(db.auditException, 'findFirst');
    await api().get(`/exceptions/${neEx.id}`).set(as('sulAuditor')).expect(404);
    expect(spy.mock.calls[0][0]?.where).toMatchObject({ id: neEx.id, regional: 'SUL' });
    spy.mockRestore();
  });
});

describe('GET /contracts/:code/timeline', () => {
  it('own regional: events with the version in force on the competence date', async () => {
    const before = await api().get(`/contracts/${SUL}/timeline?at=2025-08-31`).set(as('sulAuditor')).expect(200);
    const after = await api().get(`/contracts/${SUL}/timeline?at=2025-09-01`).set(as('sulAuditor')).expect(200);
    expect(before.body.stateAt.pricesInForce[0]).toMatchObject({ itemCode: 'I1', unitCents: 500 });
    expect(after.body.stateAt.pricesInForce[0]).toMatchObject({ itemCode: 'I1', unitCents: 560 });
    expect(before.body.events.find((e: { type: string }) => e.type === 'PRICE_CHANGE').inForce).toBe(false);
    expect(after.body.events.find((e: { type: string }) => e.type === 'PRICE_CHANGE').inForce).toBe(true);
    expect(after.body.stateAt.status).toBe('IN_FORCE');
  });

  describe('historical ceiling (?at=) respects the addendum effect date', () => {
    const code = `E2E-CEIL-${run}`;
    const ceilingAt = async (at: string) => (await api().get(`/contracts/${code}/timeline?at=${at}`).set(as('sulAuditor')).expect(200)).body.stateAt.ceilingCents;
    beforeAll(async () => {
      await db.contract.create({
        data: {
          code, category: 'LIMPEZA', regional: 'SUL', startDate: new Date('2024-03-01'), originalEnd: new Date('2026-02-28'), effectiveEnd: new Date('2026-02-28'), ceilingCents: 35_000_000, addendaCents: 5_000_000,
          events: {
            create: [
              { type: 'START', effectiveFrom: new Date('2024-03-01'), title: 'Início da vigência', description: 'x', source: 't', amountCents: 30_000_000 },
              { type: 'ADDENDUM_VALUE', effectiveFrom: new Date('2025-06-01'), title: 'Aditivo financeiro 1', description: 'y', source: 't', amountCents: 5_000_000, evidence: { dateBasis: 'STATED_IN_TEXT', statedPhrase: 'a partir de 01/06/2025' } },
            ],
          },
        },
      });
    });
    afterAll(() => db.contract.deleteMany({ where: { code } }));

    it('before the effect date the initial ceiling; from it, the one with the addendum', async () => {
      expect(await ceilingAt('2025-05-31')).toBe(30_000_000);
      expect(await ceilingAt('2025-06-01')).toBe(35_000_000);
      expect(await ceilingAt('2026-01-15')).toBe(35_000_000);
    });
  });

  describe('the original term bar stops at the early-termination cut-off', () => {
    const code = `E2E-CUT-${run}`;
    const timelineAt = async (at: string) => (await api().get(`/contracts/${code}/timeline?at=${at}`).set(as('sulAuditor')).expect(200)).body;
    const start = (body: { events: { type: string; effectiveTo: string | null; inForce: boolean }[] }) => body.events.find((e) => e.type === 'START')!;
    beforeAll(async () => {
      await db.contract.create({
        data: {
          code, category: 'LIMPEZA', regional: 'SUL', startDate: new Date('2023-10-01'), originalEnd: new Date('2026-09-30'), terminationCutoff: new Date('2026-03-31'), effectiveEnd: new Date('2026-03-31'), ceilingCents: 30_000_000, addendaCents: 0,
          events: { create: [{ type: 'START', effectiveFrom: new Date('2023-10-01'), effectiveTo: new Date('2026-09-30'), title: 'Início da vigência', description: 'x', source: 't' }] },
        },
      });
    });
    afterAll(() => db.contract.deleteMany({ where: { code } }));

    it('in force up to the cut-off, no longer after it, and the bar ends at the cut-off', async () => {
      const before = await timelineAt('2026-03-31');
      expect(start(before)).toMatchObject({ inForce: true, effectiveTo: '2026-03-31' });
      const after = await timelineAt('2026-04-01');
      expect(start(after)).toMatchObject({ inForce: false, effectiveTo: '2026-03-31' });
      expect(after.stateAt.status).toBe('AFTER_TERMINATION_CUTOFF');
    });
  });

  it('another regional: 404 identical to a missing contract', async () => {
    const other = await api().get(`/contracts/${NE}/timeline`).set(as('sulAuditor')).expect(404);
    const missing = await api().get(`/contracts/E2E-NOPE-${run}/timeline`).set(as('sulAuditor')).expect(404);
    expect(other.body).toEqual(missing.body);
  });

  it('corporate reads both; regional roles read their own; orphan reads none', async () => {
    await api().get(`/contracts/${NE}/timeline`).set(as('corporate')).expect(200);
    await api().get(`/contracts/${SUL}/timeline`).set(as('corporate')).expect(200);
    await api().get(`/contracts/${NE}/timeline`).set(as('neManager')).expect(200);
    await api().get(`/contracts/${SUL}/timeline`).set(as('orphan')).expect(404);
  });

  it('validates the competence date', async () => {
    await api().get(`/contracts/${SUL}/timeline?at=10/10/2025`).set(as('sulAuditor')).expect(400);
    await api().get(`/contracts/${SUL}/timeline?at=2025-13-45`).set(as('sulAuditor')).expect(400);
  });

  it('issues the regional filter to the database (spy on the query)', async () => {
    const spy = jest.spyOn(db.contract, 'findFirst');
    await api().get(`/contracts/${NE}/timeline`).set(as('sulAuditor')).expect(404);
    expect(spy.mock.calls[0][0]?.where).toMatchObject({ code: NE, regional: 'SUL' });
    spy.mockRestore();
  });
});

describe('POST /exceptions/:id/decision', () => {
  const decide = (who: string, id: string, body: object) => api().post(`/exceptions/${id}/decision`).set(as(who)).send(body);

  it('role insufficient: an auditor cannot approve (403), even on its own regional; nothing changes', async () => {
    const ex = await makeException(SUL, 'SUL');
    await decide('sulAuditor', ex.id, { outcome: 'APPROVED' }).expect(403);
    expect(await state(ex.id)).toMatchObject({ status: 'OPEN', version: 0 });
  });

  it('role insufficient: corporate can read everything but decides nothing (403)', async () => {
    const ex = await makeException(SUL, 'SUL');
    await decide('corporate', ex.id, { outcome: 'APPROVED' }).expect(403);
    await decide('corporate', ex.id, { outcome: 'REJECTED', reasonCode: 'FALSE_POSITIVE' }).expect(403);
    expect(await state(ex.id)).toMatchObject({ status: 'OPEN', version: 0 });
  });

  it('role check precedes the lookup: 403 reveals nothing about other regionals', async () => {
    await decide('sulAuditor', neEx.id, { outcome: 'APPROVED' }).expect(403);
    await decide('sulAuditor', NIL_UUID, { outcome: 'APPROVED' }).expect(403); // same answer for a missing id
  });

  it('another regional: 404 (reject and approve), identical to a missing id, and the exception is untouched', async () => {
    const ex = await makeException(SUL, 'SUL');
    const a = await decide('neManager', ex.id, { outcome: 'APPROVED' }).expect(404);
    const b = await decide('neManager', ex.id, { outcome: 'REJECTED', reasonCode: 'FALSE_POSITIVE' }).expect(404);
    const missing = await decide('neManager', NIL_UUID, { outcome: 'APPROVED' }).expect(404);
    expect(a.body).toEqual(missing.body);
    expect(b.body).toEqual(missing.body);
    expect(await state(ex.id)).toMatchObject({ status: 'OPEN', version: 0 });
    expect(await db.decision.count({ where: { exceptionId: ex.id } })).toBe(0);
    await decide('orphan', ex.id, { outcome: 'REJECTED', reasonCode: 'FALSE_POSITIVE' }).expect(404);
  });

  it('own regional: auditor rejects with a structured reason; manager approves', async () => {
    const r = await makeException(SUL, 'SUL');
    const rej = await decide('sulAuditor', r.id, { outcome: 'REJECTED', reasonCode: 'OTHER', comment: 'Preço foi renegociado por e-mail', contestedRule: 'PRICE_MISMATCH' }).expect(201);
    expect(rej.body).toMatchObject({ status: 'REJECTED', version: 1, decision: { reasonCode: 'OTHER', contestedRule: 'PRICE_MISMATCH' } });
    const a = await makeException(SUL, 'SUL');
    await decide('sulManager', a.id, { outcome: 'APPROVED' }).expect(201);
    expect(await state(a.id)).toMatchObject({ status: 'APPROVED', version: 1 });
    const detail = await api().get(`/exceptions/${r.id}`).set(as('sulAuditor')).expect(200);
    expect(detail.body.decision).toMatchObject({ outcome: 'REJECTED', decidedBy: 'sulAuditor' });
  });

  it('409 when already decided and when the client holds a stale version', async () => {
    const ex = await makeException(SUL, 'SUL');
    await decide('sulManager', ex.id, { outcome: 'APPROVED', expectedVersion: 0 }).expect(201);
    const again = await decide('sulManager', ex.id, { outcome: 'APPROVED' }).expect(409);
    expect(again.body.code).toBe('ALREADY_DECIDED');
    const fresh = await db.auditException.create({ data: { contractCode: SUL, regional: 'SUL', category: 'LIMPEZA', ruleCode: 'X', severity: 'LOW', title: 't', summary: 's', impactCents: 1, calcMemory: [], clauseTopic: 'PRICE', dedupeKey: `${run}:${randomUUID()}`, version: 5 } });
    const stale = await decide('sulManager', fresh.id, { outcome: 'APPROVED', expectedVersion: 2 }).expect(409);
    expect(stale.body.code).toBe('STALE_VERSION');
  });

  it('validation: rejection needs a reason (422), unknown fields and bad ids are 400', async () => {
    const ex = await makeException(SUL, 'SUL');
    await decide('sulAuditor', ex.id, { outcome: 'REJECTED' }).expect(422);
    await decide('sulAuditor', ex.id, { outcome: 'REJECTED', reasonCode: 'OTHER' }).expect(422);
    await decide('sulAuditor', ex.id, { outcome: 'MAYBE' }).expect(400);
    await decide('sulAuditor', ex.id, { outcome: 'REJECTED', reasonCode: 'FALSE_POSITIVE', regional: 'NORDESTE' }).expect(400);
    // wrong field name: the old name is NOT an alias, and the 400 says what to send (pt-BR)
    const bad = await decide('sulAuditor', ex.id, { decision: 'APPROVE' }).expect(400);
    expect(bad.body.message).toEqual(expect.arrayContaining(['O campo "decision" não é aceito nesta operação', 'O campo "outcome" é obrigatório e deve ser "APPROVED" ou "REJECTED"']));
    expect(await db.decision.count({ where: { exceptionId: ex.id } })).toBe(0);
    const badValue = await decide('sulAuditor', ex.id, { outcome: 'APPROVE' }).expect(400);
    expect(badValue.body.message).toEqual(['O campo "outcome" é obrigatório e deve ser "APPROVED" ou "REJECTED"']);
    await api().post('/exceptions/not-a-uuid/decision').set(as('sulAuditor')).send({ outcome: 'REJECTED', reasonCode: 'FALSE_POSITIVE' }).expect(400);
    expect(await state(ex.id)).toMatchObject({ status: 'OPEN', version: 0 });
  });

  it('10 parallel requests from different actors: exactly one 201, the rest 409, one decision row', async () => {
    const ex = await makeException(SUL, 'SUL');
    const res = await Promise.all(Array.from({ length: 10 }, (_, i) => (i % 2 ? decide('sulManager', ex.id, { outcome: 'APPROVED' }) : decide('sulAuditor', ex.id, { outcome: 'REJECTED', reasonCode: 'FALSE_POSITIVE' }))));
    const codes = res.map((r) => r.status).sort();
    expect(codes.filter((c) => c === 201)).toHaveLength(1);
    expect(codes.filter((c) => c === 409)).toHaveLength(9);
    expect(await db.decision.count({ where: { exceptionId: ex.id } })).toBe(1);
    expect((await state(ex.id)).version).toBe(1);
  });
});

describe('POST /contracts/:code/ask', () => {
  const ask = (who: string, code: string, question = 'Qual é o preço do item I1?') => api().post(`/contracts/${code}/ask`).set(as(who)).send({ question });

  it('own regional: AI-labelled answer grounded on the contract clauses', async () => {
    const res = await ask('sulAuditor', SUL).expect(200);
    expect(res.body).toMatchObject({ generatedByAi: true, mode: 'mock' });
    expect(res.body.sources[0]).toMatchObject({ ref: 'CLÁUSULA QUARTA', title: 'DOS PREÇOS' });
    expect(res.body.answer).toContain('R$ 5,00');
    expect(res.body.disclaimer).toBeTruthy();
  });

  it('another regional: 404 identical to a missing contract, and no content of that contract leaks', async () => {
    const other = await ask('sulAuditor', NE).expect(404);
    const missing = await ask('sulAuditor', `E2E-NOPE-${run}`).expect(404);
    expect(other.body).toEqual(missing.body);
    expect(JSON.stringify(other.body)).not.toContain(SECRET);
  });

  it('retrieval never crosses tenants: the SUL answer never contains NORDESTE text', async () => {
    const res = await ask('sulAuditor', SUL, 'Qual é o preço do item I1?').expect(200);
    const text = JSON.stringify(res.body);
    expect(text).toContain('5,00');
    expect(text).not.toContain('9,99'); // the NORDESTE contract states another price
    expect(text).not.toContain(SECRET);
  });

  it('quoting a NORDESTE secret in a SUL question retrieves nothing (sources stay empty)', async () => {
    const res = await ask('sulAuditor', SUL, `O que diz ${SECRET}?`).expect(200);
    expect(res.body.sources).toEqual([]);
    expect(res.body.answer).not.toContain('9,99');
  });

  it('every role of the regional can ask; corporate asks anywhere; orphan nowhere', async () => {
    await ask('sulManager', SUL).expect(200);
    await ask('neManager', NE).expect(200);
    const ne = await ask('corporate', NE).expect(200);
    expect(ne.body.answer).toContain('9,99');
    await ask('corporate', SUL).expect(200);
    await ask('orphan', SUL).expect(404);
    await ask('neManager', SUL).expect(404);
  });

  it('validates the question', async () => {
    await ask('sulAuditor', SUL, 'oi').expect(400);
    await api().post(`/contracts/${SUL}/ask`).set(as('sulAuditor')).send({ question: 'qual o preço?', contract: NE }).expect(400);
  });

  it('issues the regional filter to the database (spy on the query)', async () => {
    const spy = jest.spyOn(db.contract, 'findFirst');
    await ask('sulAuditor', NE).expect(404);
    expect(spy.mock.calls[0][0]?.where).toMatchObject({ code: NE, regional: 'SUL' });
    spy.mockRestore();
  });
});

/** Every error `message` the client can receive is pt-BR; codes and field names (quoted) stay in English, so quoted parts are ignored. */
describe('error messages are in pt-BR', () => {
  const ENGLISH = /\b(requires|required|must|should|not found|invalid|unauthorized|forbidden|cannot|already|expected|stale|internal server|bad request|exception|decision|rejection|approvals|comment|characters|the|with|without|reason|must be|is not)\b/i;
  const decide = (who: string, id: string, body: object) => api().post(`/exceptions/${id}/decision`).set(as(who)).send(body);
  const texts = (res: { body: { message?: unknown } }) => ([] as unknown[]).concat(res.body.message ?? []).map(String);

  it('covers the known failure scenarios, keeping status and code', async () => {
    const ex = await makeException(SUL, 'SUL');
    const decided = await makeException(SUL, 'SUL');
    await decide('sulManager', decided.id, { outcome: 'APPROVED' }).expect(201);
    const stale = await db.auditException.create({ data: { contractCode: SUL, regional: 'SUL', category: 'LIMPEZA', ruleCode: 'X', severity: 'LOW', title: 't', summary: 's', impactCents: 1, calcMemory: [], clauseTopic: 'PRICE', dedupeKey: `${run}:${randomUUID()}`, version: 5 } });

    const cases: [string, { status: number; body: { message?: unknown; code?: string } }, number, string | undefined][] = [
      ['rejection without reason', await decide('sulAuditor', ex.id, { outcome: 'REJECTED' }), 422, undefined],
      ['OTHER without comment', await decide('sulAuditor', ex.id, { outcome: 'REJECTED', reasonCode: 'OTHER' }), 422, undefined],
      ['approval carrying a reason', await decide('sulManager', ex.id, { outcome: 'APPROVED', reasonCode: 'OTHER' }), 422, undefined],
      ['stale version', await decide('sulManager', stale.id, { outcome: 'APPROVED', expectedVersion: 2 }), 409, 'STALE_VERSION'],
      ['repeated decision', await decide('sulManager', decided.id, { outcome: 'APPROVED' }), 409, 'ALREADY_DECIDED'],
      ['no token', await api().post(`/exceptions/${ex.id}/decision`).send({ outcome: 'APPROVED' }), 401, undefined],
      ['invalid token', await api().post(`/exceptions/${ex.id}/decision`).set({ Authorization: 'Bearer lixo' }).send({ outcome: 'APPROVED' }), 401, undefined],
      ['wrong credentials', await api().post('/auth/login').send({ email: 'x@y.com', password: 'errada' }), 401, undefined],
      ['insufficient role', await decide('sulAuditor', ex.id, { outcome: 'APPROVED' }), 403, undefined],
      ['another regional', await decide('neManager', ex.id, { outcome: 'APPROVED' }), 404, undefined],
      ['missing contract', await api().get('/contracts/NAO-EXISTE/timeline').set(as('sulAuditor')), 404, undefined],
      ['unknown route', await api().get('/nao-existe').set(as('sulAuditor')), 404, undefined],
      ['invalid body (wrong field name)', await decide('sulAuditor', ex.id, { decision: 'APPROVE' }), 400, undefined],
      ['invalid body (bad value)', await decide('sulAuditor', ex.id, { outcome: 'APPROVE', expectedVersion: -1, comment: 5 }), 400, undefined],
      ['invalid id', await api().get('/exceptions/not-a-uuid').set(as('sulAuditor')), 400, undefined],
      ['invalid query', await api().get('/exceptions?page=0&pageSize=500&status=XYZ&regional=NORDESTE').set(as('sulAuditor')), 400, undefined],
      ['invalid date', await api().get(`/contracts/${SUL}/timeline?at=ontem`).set(as('sulAuditor')), 400, undefined],
      ['malformed JSON', await api().post('/auth/login').set('content-type', 'application/json').send('{bad'), 400, undefined],
      ['invalid login body', await api().post('/auth/login').send({ email: 'nao-e-email', password: '' }), 400, undefined],
    ];
    for (const [name, res, status, code] of cases) {
      expect({ name, status: res.status }).toEqual({ name, status });
      if (code) expect(res.body.code).toBe(code);
      const messages = texts(res);
      expect({ name, messages }).toEqual({ name, messages: expect.arrayContaining([expect.any(String)]) });
      for (const m of messages) expect({ name, m, english: ENGLISH.test(m.replace(/"[^"]*"/g, '')) }).toEqual({ name, m, english: false });
    }
    // spot-check the wording of the one called out in the request
    expect(texts(cases[0][1])).toEqual(['Uma rejeição exige o campo "reasonCode" (motivo)']);
    expect(texts(cases[1][1])).toEqual(['O motivo "OTHER" exige um comentário de pelo menos 10 caracteres']);
  });

  it('an unexpected failure is a generic pt-BR 500 that leaks no internals', async () => {
    const spy = jest.spyOn(db.auditException, 'findMany').mockRejectedValueOnce(new Error('connection refused to 10.0.0.1:5432'));
    const res = await api().get('/exceptions').set(as('sulAuditor')).expect(500);
    spy.mockRestore();
    expect(res.body).toMatchObject({ statusCode: 500, message: 'Erro interno. Tente novamente em instantes.' });
    expect(JSON.stringify(res.body)).not.toContain('10.0.0.1');
  });
});

