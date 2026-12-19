import { segmentClauses, TOPIC_PATTERNS } from './clauses';

const original = `CONTRATO Nº CT-2024-0101 — PRESTAÇÃO DE SERVIÇOS DE LIMPEZA E CONSERVAÇÃO
CLÁUSULA PRIMEIRA – DO OBJETO. O presente contrato tem por objeto a limpeza.
CLÁUSULA QUARTA – DOS PREÇOS. Item LMP-001 a R$ 5,00/m².
CLÁUSULA QUINTA – DO NÍVEL DE SERVIÇO. A meta de SLA é de 98%.`;

describe('segmentClauses', () => {
  it('splits at clause headers keeping literal text', () => {
    const c = segmentClauses(original);
    expect(c.map((x) => x.ref)).toEqual(['PREÂMBULO', 'CLÁUSULA PRIMEIRA', 'CLÁUSULA QUARTA', 'CLÁUSULA QUINTA']);
    expect(c[2]).toMatchObject({ title: 'DOS PREÇOS', text: 'CLÁUSULA QUARTA – DOS PREÇOS. Item LMP-001 a R$ 5,00/m².' });
  });

  it('handles "CLÁUSULA ÚNICA" without a title and multi-addendum documents', () => {
    const c = segmentClauses('1º TERMO ADITIVO. CLÁUSULA ÚNICA. Acrescenta-se R$ 150.000,00.\n2º TERMO ADITIVO. CLÁUSULA ÚNICA. Acrescenta-se R$ 140.000,00.');
    expect(c.filter((x) => x.ref === 'CLÁUSULA ÚNICA')).toHaveLength(2);
    expect(c[1].text).toBe('CLÁUSULA ÚNICA. Acrescenta-se R$ 150.000,00.'); // next document heading is not part of it
    expect(c[2].text).toContain('140.000,00');
  });

  it('text without headers becomes a single document clause; empty gives none', () => {
    expect(segmentClauses('texto livre')).toEqual([{ ref: 'DOCUMENTO', title: '', text: 'texto livre' }]);
    expect(segmentClauses('  ')).toEqual([]);
  });

  it('topic patterns match the seed wording', () => {
    expect(TOPIC_PATTERNS.PRICE.test('CLÁUSULA QUARTA – DOS PREÇOS.')).toBe(true);
    expect(TOPIC_PATTERNS.SUSPENSION.test('Fica suspensa a execução... SUSPENSÃO')).toBe(true);
    expect(TOPIC_PATTERNS.REVERSAL.test('DOS ESTORNOS')).toBe(true);
  });
});
