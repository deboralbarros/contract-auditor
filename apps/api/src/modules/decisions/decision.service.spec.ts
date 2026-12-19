import { randomUUID } from 'node:crypto';
import { Prisma, PrismaClient } from '../../generated/audit/client';
import { createAuditClient } from '../../infra/audit-client';
import { DecisionConflictError, DecisionValidationError, ExceptionNotFoundError } from './decision.errors';
import { DecisionService } from './decision.service';

/** Integration + concurrency tests. Require `docker compose up -d db` and `npm run api -- db:migrate`. */
const audit: PrismaClient = createAuditClient('postgresql://app:app@localhost:5440/auditor');
const service = new DecisionService(audit);
const run = randomUUID().slice(0, 8);
const contractCode = `TEST-${run}`;
let userA: string;
let userB: string;

async function newException(extra: Partial<Prisma.AuditExceptionUncheckedCreateInput> = {}) {
  return audit.auditException.create({
    data: { contractCode, regional: 'SUL', category: 'LIMPEZA', ruleCode: 'PRICE_MISMATCH', severity: 'HIGH', title: 't', summary: 's', impactCents: 100, calcMemory: [], clauseTopic: 'PRICE', dedupeKey: `${run}:${randomUUID()}`, ...extra },
  });
}
const reject = { outcome: 'REJECTED' as const, reasonCode: 'FALSE_POSITIVE' as const };

beforeAll(async () => {
  await audit.contract.create({ data: { code: contractCode, category: 'LIMPEZA', regional: 'SUL', ceilingCents: 1, addendaCents: 0 } });
  userA = (await audit.user.create({ data: { email: `a-${run}@t.local`, name: 'A', passwordHash: 'x', role: 'REGIONAL_MANAGER', regional: 'SUL' } })).id;
  userB = (await audit.user.create({ data: { email: `b-${run}@t.local`, name: 'B', passwordHash: 'x', role: 'REGIONAL_MANAGER', regional: 'SUL' } })).id;
});
afterAll(async () => {
  await audit.auditLog.deleteMany({ where: { actorId: { in: [userA, userB] } } });
  await audit.contract.delete({ where: { code: contractCode } }); // cascades exceptions and decisions
  await audit.user.deleteMany({ where: { id: { in: [userA, userB] } } });
  await audit.$disconnect();
});

describe('DecisionService: concurrency', () => {
  it('20 parallel decisions on the same exception: exactly one wins, the rest get ALREADY_DECIDED', async () => {
    const ex = await newException();
    const attempts = Array.from({ length: 20 }, (_, i) =>
      service.decide(ex.id, i % 2 ? { outcome: 'APPROVED' } : reject, { id: i % 2 ? userA : userB, regional: 'SUL' }),
    );
    const results = await Promise.allSettled(attempts);

    const winners = results.filter((r) => r.status === 'fulfilled');
    const losers = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(winners).toHaveLength(1);
    expect(losers).toHaveLength(19);
    for (const l of losers) {
      expect(l.reason).toBeInstanceOf(DecisionConflictError);
      expect(l.reason.reason).toBe('ALREADY_DECIDED');
    }

    const decisions = await audit.decision.findMany({ where: { exceptionId: ex.id } });
    const after = await audit.auditException.findUniqueOrThrow({ where: { id: ex.id } });
    expect(decisions).toHaveLength(1);
    expect(after.version).toBe(1); // exactly one state change
    expect(after.status).toBe(decisions[0].outcome); // state and decision agree
    expect(await audit.auditLog.count({ where: { entityId: ex.id } })).toBe(1);
  });

  it('two actors holding the same version: first wins, second gets ALREADY_DECIDED (not a silent overwrite)', async () => {
    const ex = await newException();
    const [a, b] = await Promise.allSettled([
      service.decide(ex.id, { outcome: 'APPROVED' }, { id: userA, regional: 'SUL' }, 0),
      service.decide(ex.id, reject, { id: userB, regional: 'SUL' }, 0),
    ]);
    expect([a.status, b.status].sort()).toEqual(['fulfilled', 'rejected']);
    expect(await audit.decision.count({ where: { exceptionId: ex.id } })).toBe(1);
  });

  it('stale version on a still-open exception is STALE_VERSION and writes nothing', async () => {
    const ex = await newException({ version: 3 });
    await expect(service.decide(ex.id, reject, { id: userA, regional: 'SUL' }, 0)).rejects.toMatchObject({ reason: 'STALE_VERSION' });
    expect(await audit.decision.count({ where: { exceptionId: ex.id } })).toBe(0);
    expect((await audit.auditException.findUniqueOrThrow({ where: { id: ex.id } })).status).toBe('OPEN');
    // with the right version it goes through
    await expect(service.decide(ex.id, reject, { id: userA, regional: 'SUL' }, 3)).resolves.toMatchObject({ version: 4 });
  });

  it('decisions on many different exceptions in parallel all succeed (no false contention)', async () => {
    const list = await Promise.all(Array.from({ length: 10 }, () => newException()));
    const results = await Promise.allSettled(list.map((e) => service.decide(e.id, { outcome: 'APPROVED' }, { id: userA, regional: 'SUL' })));
    expect(results.every((r) => r.status === 'fulfilled')).toBe(true);
  });
});

describe('DecisionService: database constraints are the backstop', () => {
  it('UNIQUE(Decision.exceptionId) rejects a 2nd decision even when the service is bypassed', async () => {
    const ex = await newException();
    await audit.decision.create({ data: { exceptionId: ex.id, outcome: 'APPROVED', decidedById: userA } });
    await expect(audit.decision.create({ data: { exceptionId: ex.id, outcome: 'REJECTED', reasonCode: 'FALSE_POSITIVE', decidedById: userB } })).rejects.toMatchObject({ code: 'P2002' });
  });

  it('rolls back the status change if the decision insert fails (atomicity)', async () => {
    const ex = await newException();
    await audit.decision.create({ data: { exceptionId: ex.id, outcome: 'APPROVED', decidedById: userA } }); // exception still OPEN
    await expect(service.decide(ex.id, reject, { id: userB, regional: 'SUL' })).rejects.toMatchObject({ reason: 'ALREADY_DECIDED' });
    const after = await audit.auditException.findUniqueOrThrow({ where: { id: ex.id } });
    expect(after).toMatchObject({ status: 'OPEN', version: 0 }); // untouched
  });

  it('a concurrent parallel burst still leaves one Decision row per exception', async () => {
    const list = await Promise.all(Array.from({ length: 5 }, () => newException()));
    await Promise.allSettled(list.flatMap((e) => Array.from({ length: 6 }, () => service.decide(e.id, reject, { id: userA, regional: 'SUL' }))));
    for (const e of list) expect(await audit.decision.count({ where: { exceptionId: e.id } })).toBe(1);
  });
});

describe('DecisionService: rules and tenancy', () => {
  it('does not decide on SUPERSEDED exceptions', async () => {
    const ex = await newException({ status: 'SUPERSEDED' });
    await expect(service.decide(ex.id, { outcome: 'APPROVED' }, { id: userA, regional: 'SUL' })).rejects.toMatchObject({ reason: 'ALREADY_DECIDED' });
  });

  it('another regional sees NotFound and changes nothing', async () => {
    const ex = await newException();
    await expect(service.decide(ex.id, { outcome: 'APPROVED' }, { id: userA, regional: 'NORDESTE' })).rejects.toBeInstanceOf(ExceptionNotFoundError);
    expect((await audit.auditException.findUniqueOrThrow({ where: { id: ex.id } })).version).toBe(0);
  });

  it('corporate scope (regional null) can reach any regional', async () => {
    const ex = await newException();
    await expect(service.decide(ex.id, { outcome: 'APPROVED' }, { id: userA, regional: null })).resolves.toBeDefined();
  });

  it.each([
    ['rejection without reason', { outcome: 'REJECTED' as const }],
    ['OTHER without comment', { outcome: 'REJECTED' as const, reasonCode: 'OTHER' as const }],
    ['OTHER with a too-short comment', { outcome: 'REJECTED' as const, reasonCode: 'OTHER' as const, comment: 'curto' }],
    ['approval carrying a rejection reason', { outcome: 'APPROVED' as const, reasonCode: 'DATA_ERROR' as const }],
  ])('validation: %s', async (_name, input) => {
    const ex = await newException();
    await expect(service.decide(ex.id, input, { id: userA, regional: 'SUL' })).rejects.toBeInstanceOf(DecisionValidationError);
    expect((await audit.auditException.findUniqueOrThrow({ where: { id: ex.id } })).status).toBe('OPEN');
  });

  it('structured rejection stores reason, comment and contested rule', async () => {
    const ex = await newException();
    const { decision } = await service.decide(ex.id, { outcome: 'REJECTED', reasonCode: 'OTHER', comment: 'Preço foi renegociado por e-mail', contestedRule: 'PRICE_MISMATCH' }, { id: userA, regional: 'SUL' });
    expect(decision).toMatchObject({ reasonCode: 'OTHER', contestedRule: 'PRICE_MISMATCH', comment: 'Preço foi renegociado por e-mail' });
  });
});
