import { buildRuleContext } from './context';
import { AuditEngine, createDefaultEngine } from './engine';
import { GENERAL_RULES } from './general-rules';
import { CLEANING_PACK } from './packs/cleaning.pack';
import { AuditRule, CategoryPack } from './types';

const input = (category: string, sla = 94.5) => ({
  today: '2026-12-19',
  contract: { code: 'T', category, regional: 'SUL', startText: '01/01/2025', endText: '31/12/2026', extensionEndText: null, ceilingInitialCents: 100000000, addendum1Cents: null, addendum2Cents: null, legalNotes: null },
  priceRows: [{ itemCode: 'I', unitCents: 1000, startDate: '2025-01-01', endDate: null, addendumNo: 0 }],
  measurements: [{ boletimId: 1, contractCode: 'T', itemCode: 'I', executionDate: '2025-06-01', approvalDate: '2025-06-02', qty: 100, slaPct: sla }],
  movements: [{ lineId: 1, docNo: 'D', contractCode: 'T', boletimId: 1, type: 'FATURA' as const, issueDate: '2025-07-01', qty: 100, unitCents: 1000, totalCents: 100000 }],
});

describe('AuditEngine extensibility', () => {
  it('category packs apply only to their category; general rules apply to all', () => {
    const engine = createDefaultEngine();
    expect(engine.run(buildRuleContext(input('LIMPEZA'))).map((f) => f.ruleCode)).toEqual(['SLA_DEFLATOR_NOT_APPLIED']);
    expect(engine.run(buildRuleContext(input('SEGURANCA')))).toEqual([]); // category without a pack: SLA rule does not run (TI_SERVICOS has its own pack since the IT pack)
  });

  it('a new category is just a new registered pack, with no change to engine or general rules', () => {
    const custom: AuditRule = {
      code: 'CUSTOM',
      description: 'demo',
      evaluate: (ctx) => [{ ruleCode: 'CUSTOM', severity: 'LOW', contractCode: ctx.contract.code, boletimId: null, lineIds: [], title: 't', summary: 's', impactCents: 0, calcMemory: [], clauseTopic: 'TERM', dedupeKey: 'custom' }],
    };
    const pack: CategoryPack = { category: 'SEGURANCA', rules: [custom] };
    const engine = new AuditEngine(GENERAL_RULES, [pack]);
    expect(engine.run(buildRuleContext(input('SEGURANCA'))).map((f) => f.ruleCode)).toEqual(['CUSTOM']);
  });

  it('rejects registering the same category twice', () => {
    expect(() => new AuditEngine(GENERAL_RULES, [CLEANING_PACK]).register(CLEANING_PACK)).toThrow(/already registered/);
  });

  it('config precedence: defaults < pack < caller overrides', () => {
    const pack: CategoryPack = { category: 'LIMPEZA', rules: CLEANING_PACK.rules, config: { slaTargetPct: 90 } };
    const engine = new AuditEngine(GENERAL_RULES, [pack]);
    expect(engine.run(buildRuleContext(input('LIMPEZA')))).toEqual([]); // 94.5 >= pack target 90
    expect(engine.run(buildRuleContext({ ...input('LIMPEZA'), config: { slaTargetPct: 99 } }))).toHaveLength(1); // caller wins
  });

  it('is pure: findings do not depend on call order or repetition', () => {
    const engine = createDefaultEngine();
    const ctx = buildRuleContext(input('LIMPEZA'));
    expect(engine.run(ctx)).toEqual(engine.run(ctx));
  });
});
