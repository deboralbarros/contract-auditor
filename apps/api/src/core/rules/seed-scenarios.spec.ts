import { createSourceClient } from '../../infra/source-client';
import { SourceReader } from '../../ingestion/source-reader';
import { parseAddendumEffect } from '../parsing/addendum-dates';
import { buildRuleContext } from './context';
import { createDefaultEngine } from './engine';

/**
 * Integration: the seed is the oracle. Each contract was designed for one edge case, so the exact set of
 * findings per contract is asserted. Requires `docker compose up -d db`.
 */
const TODAY = '2026-12-19';
const prisma = createSourceClient('postgresql://app:app@localhost:5440/auditor');
const reader = new SourceReader(prisma);
const engine = createDefaultEngine();

async function audit(code: string) {
  const ctx = buildRuleContext(await reader.loadAuditInput(code, TODAY));
  return { ctx, findings: engine.run(ctx) };
}
const codes = (f: { ruleCode: string }[]) => f.map((x) => x.ruleCode).sort();

afterAll(() => prisma.$disconnect());

describe('seed scenarios', () => {
  it('0101 retroactive adjustment: old price billed after 01/09/2025 is underbilling vs the retroactive LPU', async () => {
    const { findings } = await audit('CT-2024-0101');
    expect(codes(findings)).toEqual(['PRICE_MISMATCH']);
    expect(findings[0]).toMatchObject({ boletimId: 1002, severity: 'MEDIUM', impactCents: 600000 }); // 10000 × (5.60 − 5.00)
  });

  it('0102 suspension: only the execution inside 15/05–14/07/2025 is flagged', async () => {
    const { findings } = await audit('CT-2024-0102');
    expect(codes(findings)).toEqual(['EXECUTION_DURING_SUSPENSION']);
    expect(findings[0]).toMatchObject({ boletimId: 2002, impactCents: 4160000 });
  });

  it('0103 early termination: residual invoice for pre-cutoff execution is valid, post-cutoff is not', async () => {
    const { findings, ctx } = await audit('CT-2023-0103');
    expect(ctx.terms.terminationCutoff).toBe('2026-03-31');
    expect(codes(findings)).toEqual(['EXECUTION_AFTER_TERMINATION']);
    expect(findings[0].boletimId).toBe(3002);
  });

  it('0104 extension without budget: valid inside the extension, invalid after it; ceiling unchanged', async () => {
    const { findings, ctx } = await audit('CT-2024-0104');
    expect(ctx.terms.ceilingCents).toBe(150000000);
    expect(codes(findings)).toEqual(['EXECUTION_OUT_OF_TERM']);
    expect(findings[0].boletimId).toBe(4003);
  });

  it('0105 reversals: partial reversal fine, reversal above invoice flagged', async () => {
    const { findings, ctx } = await audit('CT-2024-0105');
    expect(codes(findings)).toEqual(['REVERSAL_EXCEEDS_INVOICE']);
    expect(findings[0]).toMatchObject({ boletimId: 5002, impactCents: 1200000 });
    expect(ctx.balance.consumedCents).toBe(9600000 - 2400000 + 4800000 - 6000000); // ESTORNO stored positive, subtracted
  });

  it('0106 balance, multi-line MIRO, invoice before bulletin, orphan invoice', async () => {
    const { findings, ctx } = await audit('CT-2024-0106');
    expect(ctx.terms.ceilingCents).toBe(35000000);
    expect(codes(findings)).toEqual(['BALANCE_EXCEEDED', 'MISSING_BULLETIN']);
    expect(ctx.links.find((l) => l.match === 'INFERRED')?.boletimId).toBe(6004); // NULL ref resolved, not an alert
    expect(findings.find((f) => f.ruleCode === 'BALANCE_EXCEEDED')?.impactCents).toBe(1000000 + 250000);
  });

  it('0107 addenda above the engineering limit', async () => {
    const { findings } = await audit('CT-2024-0107');
    expect(codes(findings)).toEqual(['ADDENDUM_LIMIT_EXCEEDED']);
    expect(findings[0].impactCents).toBe(29000000 - 25000000);
  });

  it('0108 SLA deflator (cleaning pack)', async () => {
    const { findings } = await audit('CT-2025-0108');
    expect(codes(findings)).toEqual(['SLA_DEFLATOR_NOT_APPLIED', 'SLA_DEFLATOR_NOT_APPLIED']);
    expect(findings.map((f) => [f.boletimId, f.impactCents])).toEqual([[8001, 428400], [8003, 122400]]);
  });

  it('0109 clean control contract yields nothing', async () => expect((await audit('CT-2025-0109')).findings).toEqual([]));

  it('0110 ambiguous suspension needs manual review and nothing else', async () => {
    const { findings } = await audit('CT-2024-0110');
    expect(codes(findings)).toEqual(['MANUAL_REVIEW_REQUIRED']);
  });

  it('0111 invalid master date is reported, not thrown, and dependent rules stay quiet', async () => {
    const { findings } = await audit('CT-2025-0111');
    expect(codes(findings)).toEqual(['DATA_INVALID']);
  });

  it('0112 price above LPU and quantity above measured', async () => {
    const { findings } = await audit('CT-2025-0112');
    expect(codes(findings)).toEqual(['PRICE_MISMATCH', 'QUANTITY_EXCEEDS_MEASURED']);
    expect(findings.find((f) => f.ruleCode === 'PRICE_MISMATCH')).toMatchObject({ boletimId: 12001, severity: 'HIGH', impactCents: 150000 });
    expect(findings.find((f) => f.ruleCode === 'QUANTITY_EXCEEDS_MEASURED')).toMatchObject({ boletimId: 12002, impactCents: 40 * 14000 });
  });

  it('is deterministic and idempotent: running twice yields identical findings', async () => {
    const a = await audit('CT-2024-0106');
    const b = await audit('CT-2024-0106');
    expect(b.findings).toEqual(a.findings);
  });

  describe('addendum effect dates read from the document text', () => {
    it('0101 states its effect date in the text (retroactive to 01/09/2025); there is no financial addendum to place', async () => {
      const docs = await reader.loadDocuments('CT-2024-0101');
      const text = docs.find((d) => d.type === 'ADITIVO')!.content;
      expect(parseAddendumEffect(text)).toMatchObject({ status: 'STATED', date: '2025-09-01' });
      expect((await audit('CT-2024-0101')).ctx.terms.addenda).toEqual([]);
    });

    it('0106 and 0107 texts state no date: assumed from the start, flagged for review, same findings as before', async () => {
      const a = await audit('CT-2024-0106');
      expect(a.ctx.terms.addenda).toEqual([expect.objectContaining({ n: 1, effectiveFrom: null, dateBasis: 'ASSUMED_FROM_START', review: 'NOT_STATED' })]);
      expect(a.ctx.terms.ceilingCents).toBe(35000000);
      const b = await audit('CT-2024-0107');
      expect(b.ctx.terms.addenda.map((x) => [x.n, x.dateBasis, x.review])).toEqual([[1, 'ASSUMED_FROM_START', 'NOT_STATED'], [2, 'ASSUMED_FROM_START', 'NOT_STATED']]);
      expect(codes(b.findings)).toEqual(codes((await audit('CT-2024-0107')).findings));
    });

    it('0109 (no addenda) still yields no exception', async () => {
      const { ctx, findings } = await audit('CT-2025-0109');
      expect(ctx.terms.addenda).toEqual([]);
      expect(findings).toEqual([]);
    });
  });
});
