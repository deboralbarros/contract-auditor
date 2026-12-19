import { Movement } from '../balance/balance';
import { buildRuleContext } from './context';
import { createDefaultEngine } from './engine';
import { RULE } from './general-rules';

const engine = createDefaultEngine();
const inv = (lineId: number, issueDate: string, cents: number): Movement => ({ lineId, docNo: `D${lineId}`, contractCode: 'CT-X', boletimId: null, type: 'FATURA', issueDate, qty: 1, unitCents: cents, totalCents: cents });

/** Initial ceiling R$ 1.000,00, one addendum of R$ 500,00. */
const run = (effect: Parameters<typeof buildRuleContext>[0]['contract']['addendum1Effect'], movements: Movement[]) => {
  const ctx = buildRuleContext({
    contract: { code: 'CT-X', category: 'LIMPEZA', regional: 'SUL', startText: '01/01/2025', endText: '31/12/2026', extensionEndText: null, ceilingInitialCents: 100000, addendum1Cents: 50000, addendum2Cents: null, addendum1Effect: effect, legalNotes: null },
    priceRows: [], measurements: [], movements, today: '2026-12-19',
  });
  return { ctx, balance: engine.run(ctx).filter((f) => f.ruleCode === RULE.BALANCE_EXCEEDED) };
};
// 1.200 billed in March (above the 1.000 initial ceiling), 1.400 in total by September
const moves = [inv(1, '2025-03-10', 120000), inv(2, '2025-09-10', 20000)];

describe('balance rule and the addendum effect date', () => {
  it('stated date: billing above the previous ceiling BEFORE the effect date is detected', () => {
    const { ctx, balance } = run({ status: 'STATED', date: '2025-06-01', phrase: 'com efeitos retroativos a 01/06/2025' }, moves);
    expect(ctx.terms.addenda[0]).toMatchObject({ effectiveFrom: '2025-06-01', dateBasis: 'STATED_IN_TEXT', review: null });
    expect(balance).toHaveLength(1);
    // today the 1.500 ceiling covers 1.400, but on 10/03 the ceiling in force was 1.000: excess of 200 at that moment
    expect(balance[0]).toMatchObject({ impactCents: 20000, lineIds: [1] });
    expect(balance[0].summary).toContain('antes da data de efeito de um aditivo');
    const memory = Object.fromEntries(balance[0].calcMemory.map((c) => [c.label, c.value]));
    expect(memory['Teto vigente naquela data']).toContain('1.000,00');
    expect(memory['Aditivo 1: R$ 500,00']).toContain('01/06/2025');
  });

  it('stated date earlier than the billing: no exception (the addendum already counted)', () => {
    const { balance } = run({ status: 'STATED', date: '2025-01-01', phrase: 'a partir de 01/01/2025' }, moves);
    expect(balance).toEqual([]);
  });

  it('no date in the text: unchanged behaviour (counted from the start) and flagged for review', () => {
    const { ctx, balance } = run({ status: 'NOT_STATED' }, moves);
    expect(balance).toEqual([]);
    expect(ctx.terms.ceilingCents).toBe(150000);
    expect(ctx.terms.addenda[0]).toMatchObject({ effectiveFrom: null, dateBasis: 'ASSUMED_FROM_START', review: 'NOT_STATED' });
  });

  it('no effect input at all (older callers) behaves like NOT_STATED', () => {
    expect(run(undefined, moves).ctx.terms.addenda[0]).toMatchObject({ dateBasis: 'ASSUMED_FROM_START', review: 'NOT_STATED' });
  });

  it('malformed text presumes nothing: counted from the start, review reason recorded', () => {
    const { ctx, balance } = run({ status: 'UNRELIABLE', reason: 'MALFORMED_DATE', phrase: 'a partir de 31/02/2025' }, moves);
    expect(balance).toEqual([]);
    expect(ctx.terms.addenda[0]).toMatchObject({ effectiveFrom: null, review: 'MALFORMED_DATE' });
  });

  it('a stated date before the contract start is not trusted', () => {
    const { ctx } = run({ status: 'STATED', date: '2020-01-01', phrase: 'a partir de 01/01/2020' }, moves);
    expect(ctx.terms.addenda[0]).toMatchObject({ effectiveFrom: null, review: 'BEFORE_CONTRACT_START' });
  });
});
