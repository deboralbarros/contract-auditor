import { segmentClauses } from './clauses';
import { locateClause, LocatedDocument } from './clause-locator';

const doc = (id: number, type: string, uploadedAt: string, text: string): LocatedDocument => ({ id, type, fileName: `${type}-${id}.pdf`, uploadedAt, clauses: segmentClauses(text) });

const original = doc(1, 'CONTRATO_ORIGINAL', '2024-06-05',
  'CONTRATO\nCLÁUSULA QUARTA – DOS PREÇOS. Item LMP-001: R$ 5,20/m².\nCLÁUSULA QUINTA – DA SUSPENSÃO. A CONTRATANTE poderá suspender a execução.');
const ordem = doc(2, 'ORDEM_SUSPENSAO', '2025-05-14', 'ORDEM DE SUSPENSÃO Nº 012/2025\nCLÁUSULA ÚNICA. Fica suspensa a execução no período de 15/05/2025 a 14/07/2025.');
const aditivo = doc(3, 'ADITIVO', '2025-10-20', '1º TERMO ADITIVO\nCLÁUSULA SEGUNDA – DO REAJUSTE. Os preços unitários da LPU ficam reajustados em 12%.');

describe('locateClause', () => {
  it('prefers the specific document: the suspension order over the generic contract clause', () => {
    const c = locateClause('SUSPENSION', [original, ordem]);
    expect(c).toMatchObject({ documentType: 'ORDEM_SUSPENSAO', ref: 'CLÁUSULA ÚNICA' });
    expect(c?.text).toContain('15/05/2025 a 14/07/2025');
  });

  it('for prices prefers the addendum (latest word) over the original contract', () => {
    expect(locateClause('PRICE', [original, aditivo])).toMatchObject({ documentType: 'ADITIVO', title: 'DO REAJUSTE' });
  });

  it('falls back to the original when no specific document matches', () => {
    expect(locateClause('PRICE', [original])).toMatchObject({ documentType: 'CONTRATO_ORIGINAL', title: 'DOS PREÇOS' });
  });

  it('title matches beat text matches inside the same document type', () => {
    expect(locateClause('SUSPENSION', [original])?.title).toBe('DA SUSPENSÃO');
  });

  it('returns null when nothing supports the topic, and for no documents', () => {
    expect(locateClause('REVERSAL', [original])).toBeNull();
    expect(locateClause('PRICE', [])).toBeNull();
  });

  it('is deterministic for equal candidates (lower document id wins)', () => {
    const a = doc(9, 'ADITIVO', '2025-01-01', 'CLÁUSULA ÚNICA. Acréscimo de valor.');
    const b = doc(8, 'ADITIVO', '2025-01-01', 'CLÁUSULA ÚNICA. Acréscimo de valor.');
    expect(locateClause('ADDENDUM', [a, b])?.documentId).toBe(8);
  });
});
