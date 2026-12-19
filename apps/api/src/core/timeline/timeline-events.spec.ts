import { resolvePriceVersions } from '../pricing/price-versions';
import { buildContractTerms } from './contract-terms';
import { buildTimelineEvents } from './timeline-events';

const raw = (o: Partial<Parameters<typeof buildContractTerms>[0]> = {}) => ({
  code: 'X', startText: '01/03/2024', endText: '28/02/2026', extensionEndText: '28/02/2027', ceilingInitialCents: 100000000,
  addendum1Cents: null, addendum2Cents: null, legalNotes: null, ...o,
});

describe('buildTimelineEvents', () => {
  it('consolidates start, extension without budget and retroactive price change in chronological order', () => {
    const r = raw();
    const { versions } = resolvePriceVersions([
      { itemCode: 'LMP-001', unitCents: 500, startDate: '2024-03-01', endDate: null, addendumNo: 0 },
      { itemCode: 'LMP-001', unitCents: 560, startDate: '2025-09-01', endDate: null, addendumNo: 1 },
    ]);
    const ev = buildTimelineEvents({ terms: buildContractTerms(r), addendum1Cents: null, addendum2Cents: null, versions });
    expect(ev.map((e) => e.type)).toEqual(['START', 'PRICE_CHANGE', 'EXTENSION']);
    expect(ev[2].description).toContain('sem acréscimo de verba');
    expect(ev[1].description).toContain('R$ 5,00 → R$ 5,60');
  });

  it('places addenda at the start with an explicit date basis and attaches document evidence by amount', () => {
    const r = raw({ addendum1Cents: 5000000, legalNotes: null, extensionEndText: null });
    const ev = buildTimelineEvents({
      terms: buildContractTerms(r), addendum1Cents: 5000000, addendum2Cents: null, versions: [],
      addendumEvidence: (c) => (c === 5000000 ? { documentId: 7, uploadedAt: '2025-03-10' } : undefined),
    });
    const add = ev.find((e) => e.type === 'ADDENDUM_VALUE')!;
    expect(add.effectiveFrom).toBe('2024-03-01');
    expect(add.evidence).toEqual({ dateBasis: 'ASSUMED_FROM_START', documentId: 7, uploadedAt: '2025-03-10' });
  });

  it('includes suspension and early termination from the legal notes', () => {
    const t = buildContractTerms(raw({ extensionEndText: null, legalNotes: 'Execução suspensa de 15/05/2025 a 14/07/2025. ENCERRAMENTO ANTECIPADO. Data de corte: 31/03/2026.' }));
    const ev = buildTimelineEvents({ terms: t, addendum1Cents: null, addendum2Cents: null, versions: [] });
    expect(ev.map((e) => e.type)).toEqual(['START', 'SUSPENSION', 'EARLY_TERMINATION']);
  });

  it('an invalid start date yields no START event instead of throwing; independent events remain', () => {
    const t = buildContractTerms(raw({ startText: '31/02/2024' }));
    const ev = buildTimelineEvents({ terms: t, addendum1Cents: 100, addendum2Cents: null, versions: [] });
    expect(ev.map((e) => e.type)).toEqual(['EXTENSION']); // no START, and addenda need a start to be placed
  });

  describe('addendum effect date', () => {
    const events = (effect: Parameters<typeof buildContractTerms>[0]['addendum1Effect']) =>
      buildTimelineEvents({
        terms: buildContractTerms(raw({ addendum1Cents: 5000000, extensionEndText: null, addendum1Effect: effect })),
        addendum1Cents: 5000000, addendum2Cents: null, versions: [],
      }).find((e) => e.type === 'ADDENDUM_VALUE')!;

    it('stated date: the event is placed on that date and says where it came from', () => {
      const e = events({ status: 'STATED', date: '2025-09-01', phrase: 'com efeitos retroativos a 01/09/2025' });
      expect(e.effectiveFrom).toBe('2025-09-01');
      expect(e.evidence).toMatchObject({ dateBasis: 'STATED_IN_TEXT', statedPhrase: 'com efeitos retroativos a 01/09/2025' });
      expect(e.description).toContain('a partir de 01/09/2025');
      expect(e.description).not.toContain('revisão humana');
    });

    it('no date: placed at the start, assumed and flagged for human review', () => {
      const e = events({ status: 'NOT_STATED' });
      expect(e.effectiveFrom).toBe('2024-03-01');
      expect(e.evidence).toEqual({ dateBasis: 'ASSUMED_FROM_START' });
      expect(e.description).toContain('Data de efeito não informada, requer revisão humana');
    });

    it('malformed text: nothing is presumed, the reason is kept for the reviewer', () => {
      const e = events({ status: 'UNRELIABLE', reason: 'MALFORMED_DATE', phrase: 'a partir de 31/02/2025' });
      expect(e.effectiveFrom).toBe('2024-03-01');
      expect(e.evidence).toMatchObject({ dateBasis: 'ASSUMED_FROM_START', reviewReason: 'MALFORMED_DATE', statedPhrase: 'a partir de 31/02/2025' });
      expect(e.description).toContain('data inválida');
    });
  });
});
