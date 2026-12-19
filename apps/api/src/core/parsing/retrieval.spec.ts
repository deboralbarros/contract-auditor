import { segmentClauses } from './clauses';
import { LocatedDocument } from './clause-locator';
import { retrieveClauses } from './retrieval';

const doc = (id: number, type: string, text: string): LocatedDocument => ({ id, type, fileName: `${id}.pdf`, uploadedAt: '2025-01-01', clauses: segmentClauses(text) });
const docs = [
  doc(1, 'CONTRATO_ORIGINAL', 'CLÁUSULA PRIMEIRA – DO OBJETO. Limpeza.\nCLÁUSULA QUARTA – DOS PREÇOS. Item LMP-001 a R$ 5,00.\nCLÁUSULA QUINTA – DA SUSPENSÃO. Execução pode ser suspensa por ordem escrita.'),
  doc(2, 'ORDEM_SUSPENSAO', 'CLÁUSULA ÚNICA. Fica suspensa a execução de 15/05/2025 a 14/07/2025.'),
];

describe('retrieveClauses', () => {
  it('ranks by title and body overlap, accent-insensitive', () => {
    const r = retrieveClauses('Houve suspensão da execução?', docs);
    expect(r[0].ref).toBe('CLÁUSULA QUINTA');
    expect(r.map((c) => c.documentId)).toContain(2);
  });
  it('finds the price clause', () => expect(retrieveClauses('Qual o preço do item LMP-001?', docs)[0].title).toBe('DOS PREÇOS'));
  it('returns nothing for unrelated or empty questions', () => {
    expect(retrieveClauses('futebol campeonato', docs)).toEqual([]);
    expect(retrieveClauses('   ', docs)).toEqual([]);
  });
  it('respects k and is deterministic', () => {
    expect(retrieveClauses('execução suspensa preços', docs, 1)).toHaveLength(1);
    expect(retrieveClauses('execução suspensa', docs)).toEqual(retrieveClauses('execução suspensa', docs));
  });
});
