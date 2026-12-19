import { findAddendumEffect, parseAddendumEffect, splitAddenda } from './addendum-dates';

describe('parseAddendumEffect', () => {
  // text of CT-2024-0101_aditivo1 in the seed: the date is declared in the clause
  const ADITIVO_0101 = `1º TERMO ADITIVO AO CONTRATO Nº CT-2024-0101
CLÁUSULA PRIMEIRA – DA PRORROGAÇÃO. Fica prorrogado o prazo de vigência por 12 (doze) meses, passando a término em 28/02/2027.
CLÁUSULA SEGUNDA – DO REAJUSTE. Os preços unitários da LPU ficam reajustados em 12% (doze por cento), com efeitos retroativos a 01/09/2025, passando o item LMP-001 a R$ 5,60/m².`;

  it('reads a stated date (0101: "com efeitos retroativos a 01/09/2025")', () => {
    expect(parseAddendumEffect(ADITIVO_0101)).toEqual({ status: 'STATED', date: '2025-09-01', phrase: expect.stringContaining('retroativos a 01/09/2025') });
  });

  it('does not take the extension end date as the effect date', () => {
    expect(parseAddendumEffect('Fica prorrogado o prazo, passando a término em 28/02/2027.')).toEqual({ status: 'NOT_STATED' });
  });

  it.each([
    ['a partir de 15/03/2025', '2025-03-15'],
    ['produzindo efeitos a partir de 02/01/2026', '2026-01-02'],
    ['com efeitos retroativos desde 10/10/2025', '2025-10-10'],
    ['Aditivo com efeito  a\npartir de 05/05/2025.', '2025-05-05'],
  ])('recognises "%s"', (text, date) => {
    expect(parseAddendumEffect(text)).toMatchObject({ status: 'STATED', date });
  });

  it('no date in the text (0106): nothing is presumed', () => {
    expect(parseAddendumEffect('Fica acrescido o valor de R$ 50.000,00 ao valor global do contrato, que passa a ser de R$ 350.000,00.')).toEqual({ status: 'NOT_STATED' });
    expect(parseAddendumEffect(null)).toEqual({ status: 'NOT_STATED' });
  });

  it.each([
    ['impossible calendar date', 'com efeitos retroativos a 31/02/2025'],
    ['short year', 'a partir de 1/9/25'],
    ['month 13', 'a partir de 10/13/2025'],
  ])('malformed text (%s) presumes nothing', (_n, text) => {
    expect(parseAddendumEffect(text)).toMatchObject({ status: 'UNRELIABLE', reason: 'MALFORMED_DATE' });
  });

  it('conflicting dates presume nothing', () => {
    expect(parseAddendumEffect('com efeitos retroativos a 01/09/2025 e, a partir de 01/10/2025, novo valor')).toMatchObject({ status: 'UNRELIABLE', reason: 'CONFLICTING_DATES' });
  });

  it('a malformed date next to a valid one is still unreliable', () => {
    expect(parseAddendumEffect('a partir de 01/09/2025; efeitos a 99/99/2025')).toMatchObject({ status: 'UNRELIABLE' });
  });
});

describe('findAddendumEffect', () => {
  const two = '1º TERMO ADITIVO. Acrescenta-se o valor de R$ 150.000,00, com efeitos a partir de 01/08/2025.\n2º TERMO ADITIVO. Acrescenta-se o valor de R$ 140.000,00 ao contrato.';
  it('looks only inside the part that mentions the amount', () => {
    expect(splitAddenda(two)).toHaveLength(2);
    expect(findAddendumEffect([{ type: 'ADITIVO', content: two }], 'R$ 150.000,00')).toMatchObject({ status: 'STATED', date: '2025-08-01' });
    expect(findAddendumEffect([{ type: 'ADITIVO', content: two }], 'R$ 140.000,00')).toEqual({ status: 'NOT_STATED' });
  });
  it('ignores non-addendum documents and unknown amounts', () => {
    expect(findAddendumEffect([{ type: 'CONTRATO_ORIGINAL', content: 'R$ 150.000,00 a partir de 01/08/2025' }], 'R$ 150.000,00')).toEqual({ status: 'NOT_STATED' });
    expect(findAddendumEffect([{ type: 'ADITIVO', content: two }], 'R$ 1,00')).toEqual({ status: 'NOT_STATED' });
  });
});
