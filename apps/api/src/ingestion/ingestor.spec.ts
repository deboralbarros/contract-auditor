import { AuditEngine, createDefaultEngine } from '../core/rules/engine';
import { createAuditClient } from '../infra/audit-client';
import { createSourceClient } from '../infra/source-client';
import { DecisionService } from '../modules/decisions/decision.service';
import { Ingestor } from './ingestor';
import { SourceReader } from './source-reader';

/** Integration tests on a dedicated source contract, restored afterwards. Require the docker compose db. */
const CODE = 'CT-2025-0112'; // 2 findings: PRICE_MISMATCH + QUANTITY_EXCEEDS_MEASURED
const TODAY = '2026-12-19';
const source = createSourceClient('postgresql://app:app@localhost:5440/auditor');
const audit = createAuditClient('postgresql://app:app@localhost:5440/auditor');
const reader = new SourceReader(source);
const real = new Ingestor(reader, audit, createDefaultEngine());

const exceptions = () => audit.auditException.findMany({ where: { contractCode: CODE }, orderBy: { dedupeKey: 'asc' } });
const counts = async () => ({
  exceptions: await audit.auditException.count({ where: { contractCode: CODE } }),
  events: await audit.contractEvent.count({ where: { contractCode: CODE } }),
  prices: await audit.priceVersion.count({ where: { contractCode: CODE } }),
  measurements: await audit.measurement.count({ where: { contractCode: CODE } }),
  invoices: await audit.invoiceEntry.count({ where: { contractCode: CODE } }),
  documents: await audit.legalDocument.count({ where: { contractCode: CODE } }),
});

async function reset() {
  await audit.auditException.deleteMany({ where: { contractCode: CODE } }); // cascades decisions and drafts
  await real.ingestContract(CODE, TODAY);
}

beforeAll(reset);
afterAll(async () => {
  await reset(); // leave the demo database in its clean ingested state
  await Promise.all([source.$disconnect(), audit.$disconnect()]);
});

describe('Ingestor', () => {
  it('first run consolidates contract, children and exceptions', async () => {
    const c = await counts();
    expect(c).toMatchObject({ exceptions: 2, prices: 1, measurements: 2, invoices: 2, documents: 1 });
    const contract = await audit.contract.findUniqueOrThrow({ where: { code: CODE } });
    expect(contract).toMatchObject({ regional: 'SUL', category: 'TI_SERVICOS' });
    expect(Number(contract.ceilingCents)).toBe(20000000);
  });

  it('is idempotent: a second run changes nothing and creates nothing', async () => {
    const before = { c: await counts(), ex: (await exceptions()).map((e) => [e.id, e.dedupeKey, e.version]) };
    const summary = await real.ingestContract(CODE, TODAY);
    expect(summary).toMatchObject({ created: 0, refreshed: 2, reopened: 0, superseded: 0 });
    expect(await counts()).toEqual(before.c);
    expect((await exceptions()).map((e) => [e.id, e.dedupeKey, e.version])).toEqual(before.ex); // same ids, same versions
  });

  it('parallel runs of the same contract do not duplicate or deadlock', async () => {
    const before = await counts();
    const results = await Promise.allSettled(Array.from({ length: 6 }, () => real.ingestContract(CODE, TODAY)));
    expect(results.filter((r) => r.status === 'rejected')).toEqual([]);
    expect(await counts()).toEqual(before);
  });

  it('parallel runs for different contracts all succeed', async () => {
    const results = await Promise.allSettled(['CT-2024-0101', 'CT-2024-0102', 'CT-2025-0108', 'CT-2025-0112'].map((c) => real.ingestContract(c, TODAY)));
    expect(results.every((r) => r.status === 'fulfilled')).toBe(true);
  });

  it('a human decision survives re-ingestion untouched', async () => {
    const [target] = await exceptions();
    const user = await audit.user.upsert({ where: { email: 'ingest-test@t.local' }, create: { email: 'ingest-test@t.local', name: 't', passwordHash: 'x', role: 'REGIONAL_MANAGER', regional: 'SUL' }, update: {} });
    await new DecisionService(audit).decide(target.id, { outcome: 'APPROVED' }, { id: user.id, regional: 'SUL' });
    await real.ingestContract(CODE, TODAY);
    const after = await audit.auditException.findUniqueOrThrow({ where: { id: target.id }, include: { decision: true } });
    expect(after).toMatchObject({ status: 'APPROVED', version: 1 });
    expect(after.decision?.outcome).toBe('APPROVED');
    await audit.auditLog.deleteMany({ where: { actorId: user.id } });
    await audit.decision.deleteMany({ where: { decidedById: user.id } });
    await audit.user.delete({ where: { id: user.id } });
  });

  it('open exceptions whose finding disappears become SUPERSEDED, and reopen if it comes back', async () => {
    await reset();
    const silent = new Ingestor(reader, audit, new AuditEngine([])); // no rules: nothing is found
    const gone = await silent.ingestContract(CODE, TODAY);
    expect(gone.superseded).toBe(2);
    expect((await exceptions()).every((e) => e.status === 'SUPERSEDED' && e.version === 1)).toBe(true);

    const back = await real.ingestContract(CODE, TODAY);
    expect(back.reopened).toBe(2);
    expect((await exceptions()).every((e) => e.status === 'OPEN' && e.version === 2)).toBe(true);
  });

  it('stores the timeline with document evidence and clause segmentation', async () => {
    await real.ingestContract('CT-2024-0106', TODAY);
    const add = await audit.contractEvent.findFirstOrThrow({ where: { contractCode: 'CT-2024-0106', type: 'ADDENDUM_VALUE' } });
    expect(add.evidence).toMatchObject({ dateBasis: 'ASSUMED_FROM_START', fileName: 'CT-2024-0106_aditivo1.pdf', uploadedAt: '2025-03-10' });
    const doc = await audit.legalDocument.findFirstOrThrow({ where: { contractCode: 'CT-2024-0106', type: 'CONTRATO_ORIGINAL' } });
    expect(doc.contentHash).toMatch(/^[0-9a-f]{64}$/);
    expect((doc.clauses as { ref: string }[]).map((c) => c.ref)).toContain('CLÁUSULA QUARTA');
  });
});
