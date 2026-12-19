import { addDays, formatBrDate, parseBrDate } from './dates';
import { formatBrl, lineTotal, toCents } from './money';
import { parseLegalNotes } from './legal-notes';

describe('parseBrDate', () => {
  it.each([
    ['01/03/2024', '2024-03-01'],
    ['29/02/2028', '2028-02-29'],
    [' 31/12/2025 ', '2025-12-31'],
  ])('parses %s', (input, iso) => expect(parseBrDate(input)).toBe(iso));

  it.each(['31/02/2027', '29/02/2025', '2024-03-01', '1/3/2024', '', '32/01/2024', '00/01/2024'])('rejects %p', (input) =>
    expect(parseBrDate(input)).toBeNull(),
  );

  it('handles null/undefined', () => {
    expect(parseBrDate(null)).toBeNull();
    expect(parseBrDate(undefined)).toBeNull();
  });

  it('round-trips and adds days across month/year/leap boundaries', () => {
    expect(formatBrDate('2025-09-01')).toBe('01/09/2025');
    expect(addDays('2025-09-01', -1)).toBe('2025-08-31');
    expect(addDays('2025-12-31', 1)).toBe('2026-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  });
});

describe('money', () => {
  it.each([
    ['1200000.00', 120000000],
    ['5.6', 560],
    ['0.05', 5],
    ['-12.30', -1230],
    ['19800', 1980000],
  ])('toCents(%s)', (input, cents) => expect(toCents(input)).toBe(cents));

  it('accepts Decimal-like objects and null', () => {
    expect(toCents({ toFixed: () => '3.58' })).toBe(358);
    expect(toCents(null)).toBe(0);
  });

  it('rejects garbage', () => expect(() => toCents('12,50')).toThrow());

  it('formats BRL', () => {
    expect(formatBrl(120000000)).toBe('R$ 1.200.000,00');
    expect(formatBrl(-5)).toBe('-R$ 0,05');
  });

  it('computes line totals without float drift', () => {
    expect(lineTotal(4000, 358)).toBe(1432000);
    expect(lineTotal(0.1 + 0.2, 100)).toBe(30);
  });
});

describe('parseLegalNotes (texts copied from the seed)', () => {
  it('suspension range', () => {
    const r = parseLegalNotes(
      'SUSPENSÃO TEMPORÁRIA: execução suspensa de 15/05/2025 a 14/07/2025 por ordem da Diretoria Regional (OS 012/2025). Retomada em 15/07/2025.',
    );
    expect(r.suspensions).toEqual([{ from: '2025-05-15', to: '2025-07-14' }]);
    expect(r.terminationCutoff).toBeNull();
    expect(r.issues).toEqual([]);
  });

  it('early termination cut-off', () => {
    const r = parseLegalNotes(
      'ENCERRAMENTO ANTECIPADO por mútuo acordo (Termo de Encerramento nº 03/2026). Data de corte: 31/03/2026. Serviços executados até a data de corte poderão ser faturados após essa data.',
    );
    expect(r.terminationCutoff).toBe('2026-03-31');
    expect(r.suspensions).toEqual([]);
    expect(r.issues).toEqual([]);
  });

  it('ambiguous suspension without dates is flagged, never guessed', () => {
    const r = parseLegalNotes(
      'Contrato com execução parcialmente suspensa conforme alinhamento verbal com a fiscalização; aguardando parecer jurídico.',
    );
    expect(r.suspensions).toEqual([]);
    expect(r.issues.map((i) => i.code)).toEqual(['SUSPENSION_UNPARSED']);
  });

  it('termination without a date is flagged', () => {
    const r = parseLegalNotes('Encerramento antecipado acordado entre as partes.');
    expect(r.terminationCutoff).toBeNull();
    expect(r.issues.map((i) => i.code)).toEqual(['TERMINATION_UNPARSED']);
  });

  it('ignores unrelated dates (retroactive adjustment, addenda with money)', () => {
    for (const text of [
      '1º Termo Aditivo: prorrogação por 12 meses e reajuste anual de 12% sobre os preços unitários da LPU, com efeitos retroativos a 01/09/2025.',
      '1º Termo Aditivo: acréscimo de R$ 50.000,00 ao valor global do contrato.',
      '2º Termo Aditivo: prorrogação do prazo por 6 meses, sem acréscimo de valor.',
    ]) {
      expect(parseLegalNotes(text)).toEqual({ suspensions: [], terminationCutoff: null, issues: [] });
    }
  });

  it('supports several suspension ranges and "até"', () => {
    const r = parseLegalNotes('Suspensão de 01/02/2025 até 10/02/2025. Nova suspensão de 01/06/2025 a 30/06/2025.');
    expect(r.suspensions).toHaveLength(2);
  });

  it('flags an inverted or invalid range', () => {
    expect(parseLegalNotes('Suspensão de 10/07/2025 a 01/07/2025.').issues[0].code).toBe('SUSPENSION_UNPARSED');
    expect(parseLegalNotes('Suspensão de 10/02/2025 a 31/02/2025.').issues[0].code).toBe('SUSPENSION_UNPARSED');
  });

  it.each([null, undefined, '', '   '])('empty input %p', (v) =>
    expect(parseLegalNotes(v)).toEqual({ suspensions: [], terminationCutoff: null, issues: [] }),
  );
});
