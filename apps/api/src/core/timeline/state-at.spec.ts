import { resolvePriceVersions } from '../pricing/price-versions';
import { buildContractTerms } from './contract-terms';
import { coversDate, stateAt } from './state-at';

const terms = buildContractTerms({
  code: 'C', startText: '01/03/2024', endText: '28/02/2026', extensionEndText: '28/02/2027', ceilingInitialCents: 100000000,
  addendum1Cents: null, addendum2Cents: null, legalNotes: 'Execução suspensa de 15/05/2025 a 14/07/2025.',
});
const { versions } = resolvePriceVersions([
  { itemCode: 'LMP-001', unitCents: 500, startDate: '2024-03-01', endDate: null, addendumNo: 0 },
  { itemCode: 'LMP-001', unitCents: 560, startDate: '2025-09-01', endDate: null, addendumNo: 1 },
  { itemCode: 'LMP-002', unitCents: 320, startDate: '2024-03-01', endDate: null, addendumNo: 0 },
]);

describe('stateAt', () => {
  it('picks the version in force on the competence date, per item', () => {
    const s = stateAt(terms, versions, '2025-06-15');
    expect(s.status).toBe('SUSPENDED');
    expect(s.pricesInForce.map((p) => [p.itemCode, p.unitCents])).toEqual([['LMP-001', 500], ['LMP-002', 320]]);
  });

  it('switches version exactly on the adjustment date', () => {
    expect(stateAt(terms, versions, '2025-08-31').pricesInForce[0].unitCents).toBe(500);
    expect(stateAt(terms, versions, '2025-09-01').pricesInForce[0].unitCents).toBe(560);
  });

  it('reports status outside the term and an empty price set before the first version', () => {
    expect(stateAt(terms, versions, '2027-03-01').status).toBe('AFTER_END');
    expect(stateAt(terms, versions, '2024-01-01')).toMatchObject({ status: 'BEFORE_START', pricesInForce: [] });
  });
});

describe('coversDate', () => {
  it.each([
    [{ from: '2025-01-01', to: '2025-01-31' }, '2025-01-31', true],
    [{ from: '2025-01-01', to: '2025-01-31' }, '2025-02-01', false],
    [{ from: '2025-01-01', to: null }, '2030-01-01', true],
    [{ from: '2025-01-01', to: null }, '2024-12-31', false],
  ])('%j on %s', (i, d, expected) => expect(coversDate(i, d)).toBe(expected));
});
