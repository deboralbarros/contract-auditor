import { Movement } from '../../balance/balance';
import { buildRuleContext } from '../context';
import { createDefaultEngine } from '../engine';
import { RULE } from '../general-rules';

const engine = createDefaultEngine();

/** One bulletin of 100 units at R$ 10,00 (LPU), executed 01/06/2025, billed in July. */
const audit = (category: string, o: { sla?: number; chargedUnitCents?: number; billedCents?: number } = {}) => {
  const unit = o.chargedUnitCents ?? 1000;
  const mov: Movement = { lineId: 1, docNo: 'D1', contractCode: 'T', boletimId: 1, type: 'FATURA', issueDate: '2025-07-01', qty: 100, unitCents: unit, totalCents: o.billedCents ?? 100 * unit };
  return engine.run(
    buildRuleContext({
      today: '2026-12-19',
      contract: { code: 'T', category, regional: 'SUL', startText: '01/01/2025', endText: '31/12/2026', extensionEndText: null, ceilingInitialCents: 100000000, addendum1Cents: null, addendum2Cents: null, legalNotes: null },
      priceRows: [{ itemCode: 'I', unitCents: 1000, startDate: '2025-01-01', endDate: null, addendumNo: 0 }],
      measurements: [{ boletimId: 1, contractCode: 'T', itemCode: 'I', executionDate: '2025-06-01', approvalDate: '2025-06-02', qty: 100, slaPct: o.sla ?? 98 }],
      movements: [mov],
    }),
  );
};
const only = (f: ReturnType<typeof audit>, code: string) => f.filter((x) => x.ruleCode === code);

describe('TI_SERVICOS pack: SLA deflator table (premise: 2% / 5% / 10%)', () => {
  it('SLA at or above the 98% target: no finding', () => {
    expect(audit('TI_SERVICOS', { sla: 98 })).toEqual([]);
    expect(audit('TI_SERVICOS', { sla: 99.5 })).toEqual([]);
  });

  // base = 100 x R$ 10,00 = R$ 1.000,00 billed in full
  it.each([
    [97, 2, 2000],
    [96, 2, 2000], // boundary is inclusive
    [95, 5, 5000],
    [93, 5, 5000],
    [92.9, 10, 10000],
    [50, 10, 10000],
  ])('SLA %s%% -> deflator %s%%: billed in full, overpaid %s cents', (sla, pct, impact) => {
    const f = only(audit('TI_SERVICOS', { sla }), RULE.SLA_DEFLATOR_NOT_APPLIED);
    expect(f).toHaveLength(1);
    expect(f[0].impactCents).toBe(impact);
    expect(f[0].calcMemory.find((c) => c.label.startsWith('Faixa'))!.value).toContain(`${pct}% para SLA`);
    expect(f[0].calcMemory.find((c) => c.label === 'Valor devido')!.value).toContain(((100000 - impact) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 }));
  });

  it('already billed with the right deflator: no finding', () => {
    expect(audit('TI_SERVICOS', { sla: 94, billedCents: 95000 })).toEqual([]);
  });

  it('is deliberately milder than LIMPEZA for the same SLA (94,5%: TI 5% vs LIMPEZA 7%)', () => {
    const ti = only(audit('TI_SERVICOS', { sla: 94.5 }), RULE.SLA_DEFLATOR_NOT_APPLIED)[0];
    const clean = only(audit('LIMPEZA', { sla: 94.5 }), RULE.SLA_DEFLATOR_NOT_APPLIED)[0];
    expect([ti.impactCents, clean.impactCents]).toEqual([5000, 7000]);
  });
});

describe('TI_SERVICOS pack: price rounding tolerance (premise: R$ 0,01 per unit)', () => {
  it('1 cent above or below the LPU is tolerated', () => {
    expect(only(audit('TI_SERVICOS', { chargedUnitCents: 1001 }), RULE.PRICE_MISMATCH)).toEqual([]);
    expect(only(audit('TI_SERVICOS', { chargedUnitCents: 999 }), RULE.PRICE_MISMATCH)).toEqual([]);
  });
  it('2 cents is an exception, with the tolerance shown in the calculation memory', () => {
    const f = only(audit('TI_SERVICOS', { chargedUnitCents: 1002 }), RULE.PRICE_MISMATCH);
    expect(f).toHaveLength(1);
    expect(f[0].impactCents).toBe(200);
    expect(f[0].calcMemory.map((c) => c.label)).toContain('Tolerância de arredondamento (premissa)');
    expect(only(audit('TI_SERVICOS', { chargedUnitCents: 998 }), RULE.PRICE_MISMATCH)).toHaveLength(1);
  });
});

describe('other categories are not affected by the TI pack', () => {
  it.each(['LIMPEZA', 'ENGENHARIA', 'SEGURANCA'])('%s: 1 cent difference is still an exception (no tolerance)', (cat) => {
    const f = only(audit(cat, { chargedUnitCents: 1001 }), RULE.PRICE_MISMATCH);
    expect(f).toHaveLength(1);
    expect(f[0].impactCents).toBe(100);
    expect(f[0].calcMemory.map((c) => c.label)).not.toContain('Tolerância de arredondamento (premissa)');
  });
  it('ENGENHARIA and an unknown category do not run the SLA rule; LIMPEZA keeps its own 3/7/12 table', () => {
    expect(only(audit('ENGENHARIA', { sla: 90 }), RULE.SLA_DEFLATOR_NOT_APPLIED)).toEqual([]);
    expect(only(audit('SEGURANCA', { sla: 90 }), RULE.SLA_DEFLATOR_NOT_APPLIED)).toEqual([]);
    expect(only(audit('LIMPEZA', { sla: 90 }), RULE.SLA_DEFLATOR_NOT_APPLIED)[0].impactCents).toBe(12000);
  });
});
