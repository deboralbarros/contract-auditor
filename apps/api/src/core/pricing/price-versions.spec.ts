import { priceOn, resolvePriceVersions } from './price-versions';

const row = (itemCode: string, unitCents: number, startDate: string, endDate: string | null = null, addendumNo = 0) => ({
  itemCode, unitCents, startDate, endDate, addendumNo,
});

describe('resolvePriceVersions / priceOn', () => {
  // Source pattern: both rows keep dt_fim_vigencia NULL even though a newer price exists.
  const { versions, issues } = resolvePriceVersions([
    row('LMP-001', 560, '2025-09-01', null, 1),
    row('LMP-001', 500, '2024-03-01'),
    row('LMP-002', 320, '2024-03-01'),
  ]);

  it('closes a NULL end at the day before the next version', () => {
    expect(versions.find((v) => v.unitCents === 500)?.validTo).toBe('2025-08-31');
    expect(versions.find((v) => v.unitCents === 560)?.validTo).toBeNull();
    expect(issues).toEqual([]);
  });

  it.each([
    ['LMP-001', '2024-02-29', null], // before first version
    ['LMP-001', '2024-03-01', 500],
    ['LMP-001', '2025-07-15', 500],
    ['LMP-001', '2025-08-31', 500],
    ['LMP-001', '2025-09-01', 560], // boundary: retroactive adjustment date
    ['LMP-001', '2026-12-19', 560],
    ['LMP-002', '2026-01-01', 320],
    ['NOPE', '2025-01-01', null],
  ])('%s on %s', (item, date, cents) => expect(priceOn(versions, item, date)?.unitCents ?? null).toBe(cents));

  it('retroactive: price registered later still prices an old competence by its own date', () => {
    expect(priceOn(versions, 'LMP-001', '2025-10-10')?.unitCents).toBe(560);
  });

  it('reports overlap, gap and duplicate start', () => {
    const overlap = resolvePriceVersions([row('A', 1, '2024-01-01', '2024-12-31'), row('A', 2, '2024-06-01')]);
    expect(overlap.issues.map((i) => i.code)).toEqual(['PRICE_OVERLAP']);
    const gap = resolvePriceVersions([row('A', 1, '2024-01-01', '2024-03-31'), row('A', 2, '2024-06-01')]);
    expect(gap.issues.map((i) => i.code)).toEqual(['PRICE_GAP']);
    expect(priceOn(gap.versions, 'A', '2024-04-15')).toBeNull();
    const dup = resolvePriceVersions([row('A', 1, '2024-01-01', null, 0), row('A', 2, '2024-01-01', null, 1)]);
    expect(dup.issues.map((i) => i.code)).toEqual(['PRICE_DUPLICATE_START']);
    expect(dup.versions).toHaveLength(1);
    expect(dup.versions[0].unitCents).toBe(2);
  });

  it('keeps an explicit end on the last version', () => {
    const r = resolvePriceVersions([row('A', 1, '2024-01-01', '2024-12-31')]);
    expect(priceOn(r.versions, 'A', '2025-01-01')).toBeNull();
  });
});
