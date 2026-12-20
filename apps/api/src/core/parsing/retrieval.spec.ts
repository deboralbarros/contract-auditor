import { segmentClauses } from './clauses';
import { LocatedDocument } from './clause-locator';
import { SourceReader } from '../../ingestion/source-reader';
import { createSourceClient } from '../../infra/source-client';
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

describe('retrieveClauses: the addendum clause is not crowded out by its own preamble', () => {
  // text of CT-2024-0106_aditivo1 in the seed, plus a contract that also talks about "valor"
  const aditivo = doc(10, 'ADITIVO', '1º TERMO ADITIVO AO CONTRATO Nº CT-2024-0106\nCLÁUSULA PRIMEIRA – DO ACRÉSCIMO. Fica acrescido o valor de R$ 50.000,00 ao valor global do contrato, que passa a ser de R$ 350.000,00.');
  const original = doc(11, 'CONTRATO_ORIGINAL', 'CONTRATO Nº CT-2024-0106 — SERVIÇOS DE TI\nCLÁUSULA PRIMEIRA – DO OBJETO. Serviços de TI.\nCLÁUSULA TERCEIRA – DO VALOR. O valor global do contrato é de R$ 300.000,00.\nCLÁUSULA QUARTA – DOS PREÇOS. Valor do item TI-001 a R$ 25,00.');
  const adit = { ...aditivo, fileName: 'CT-2024-0106_aditivo1.pdf' };

  it('"Qual foi o valor do 1º Termo Aditivo?" retrieves the clause that adds R$ 50.000,00', () => {
    const r = retrieveClauses('Qual foi o valor do 1º Termo Aditivo?', [original, adit]);
    expect(r[0]).toMatchObject({ documentType: 'ADITIVO', ref: 'CLÁUSULA PRIMEIRA' });
    expect(r[0].text).toContain('R$ 50.000,00');
    const pre = r.findIndex((c) => c.ref === 'PREÂMBULO');
    expect(pre === -1 || pre > 0).toBe(true); // the bare preamble never outranks the operative clause
  });

  it('the document type and file name help rank, but never create a candidate (anti-hallucination)', () => {
    expect(retrieveClauses('aditivo futebol', [adit]).every((c) => c.score > 0)).toBe(true);
    expect(retrieveClauses('futebol campeonato aditivo2', [adit])).toEqual([]);
    expect(retrieveClauses('xadrez', [adit, original])).toEqual([]);
  });
});

describe('retrieveClauses on the real seed (CT-2024-0106)', () => {
  const prisma = createSourceClient('postgresql://app:app@localhost:5440/auditor');
  afterAll(() => prisma.$disconnect());
  it('finds the addendum clause among the top results', async () => {
    const reader = new SourceReader(prisma);
    const docs: LocatedDocument[] = (await reader.loadDocuments('CT-2024-0106')).map((d) => ({ id: d.id, type: d.type, fileName: d.fileName, uploadedAt: d.uploadedAt, clauses: segmentClauses(d.content) }));
    const r = retrieveClauses('Qual foi o valor do 1º Termo Aditivo?', docs);
    expect(r.some((c) => c.documentType === 'ADITIVO' && c.text.includes('R$ 50.000,00'))).toBe(true);
    expect(r.length).toBeLessThanOrEqual(3); // k stays 3: the fix is ranking, not a wider net
  });
});

