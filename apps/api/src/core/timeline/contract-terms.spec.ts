import { buildContractTerms, RawContract, statusOnExecutionDate } from './contract-terms';

const base: RawContract = {
  code: 'X',
  startText: '01/01/2024',
  endText: '31/12/2025',
  extensionEndText: null,
  ceilingInitialCents: 100000,
  addendum1Cents: null,
  addendum2Cents: null,
  legalNotes: null,
};

describe('buildContractTerms', () => {
  it('sums fixed-column addenda treating NULL as zero', () => {
    expect(buildContractTerms({ ...base, addendum1Cents: 5000 }).ceilingCents).toBe(105000);
    expect(buildContractTerms({ ...base, addendum1Cents: 15000000, addendum2Cents: 14000000 }).addendaCents).toBe(29000000);
    expect(buildContractTerms(base).ceilingCents).toBe(100000);
  });

  it('extension without budget moves the end but not the ceiling', () => {
    const t = buildContractTerms({ ...base, extensionEndText: '30/06/2026' });
    expect(t.effectiveEnd).toBe('2026-06-30');
    expect(t.ceilingCents).toBe(100000);
  });

  it('an extension earlier than the original end never shortens the contract', () => {
    expect(buildContractTerms({ ...base, extensionEndText: '30/06/2025' }).effectiveEnd).toBe('2025-12-31');
  });

  it('early termination caps the end', () => {
    const t = buildContractTerms({
      ...base,
      endText: '30/09/2026',
      legalNotes: 'ENCERRAMENTO ANTECIPADO por mútuo acordo. Data de corte: 31/03/2026.',
    });
    expect(t.effectiveEnd).toBe('2026-03-31');
    expect(t.terminationCutoff).toBe('2026-03-31');
  });

  it('reports an impossible date instead of throwing, leaving the end unresolved', () => {
    const t = buildContractTerms({ ...base, endText: '31/02/2027' });
    expect(t.issues).toEqual([expect.objectContaining({ code: 'INVALID_DATE', field: 'dt_fim_orig' })]);
    expect(t.effectiveEnd).toBeNull();
  });

  it('propagates legal-notes issues', () => {
    const t = buildContractTerms({ ...base, legalNotes: 'execução parcialmente suspensa conforme alinhamento verbal' });
    expect(t.issues.map((i) => i.code)).toEqual(['SUSPENSION_UNPARSED']);
  });
});

describe('statusOnExecutionDate (uses the EXECUTION date, not invoice date)', () => {
  const suspended = buildContractTerms({ ...base, legalNotes: 'Execução suspensa de 15/05/2025 a 14/07/2025.' });
  const terminated = buildContractTerms({
    ...base,
    endText: '30/09/2026',
    startText: '01/10/2023',
    legalNotes: 'ENCERRAMENTO ANTECIPADO. Data de corte: 31/03/2026.',
  });
  const extended = buildContractTerms({ ...base, extensionEndText: '30/06/2026' });

  it.each([
    [suspended, '2025-05-14', 'IN_FORCE'],
    [suspended, '2025-05-15', 'SUSPENDED'],
    [suspended, '2025-06-10', 'SUSPENDED'],
    [suspended, '2025-07-14', 'SUSPENDED'],
    [suspended, '2025-07-15', 'IN_FORCE'],
    [terminated, '2026-03-20', 'IN_FORCE'], // residual: executed before the cut-off
    [terminated, '2026-03-31', 'IN_FORCE'],
    [terminated, '2026-04-10', 'AFTER_TERMINATION_CUTOFF'],
    [extended, '2026-03-12', 'IN_FORCE'], // only valid because of the extension
    [extended, '2026-07-08', 'AFTER_END'],
    [extended, '2023-12-31', 'BEFORE_START'],
  ] as const)('%#: %s -> %s', (terms, date, expected) => expect(statusOnExecutionDate(terms, date)).toBe(expected));
});
