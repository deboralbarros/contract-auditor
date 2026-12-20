import { LocatedClause, LocatedDocument } from './clause-locator';

const STOPWORDS = new Set(['para', 'como', 'qual', 'quais', 'quando', 'este', 'esta', 'esse', 'essa', 'sobre', 'pelo', 'pela', 'dos', 'das', 'uma', 'com', 'que', 'tem', 'foi', 'ser', 'sao', 'nos', 'nas', 'por', 'contrato', 'existe']);

const normalize = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const tokens = (s: string): string[] => [...new Set(normalize(s).split(/[^a-z0-9]+/).filter((t) => t.length > 2 && !STOPWORDS.has(t)))];

export interface RetrievedClause extends LocatedClause {
  score: number;
}

const PREAMBLE_REFS = new Set(['PREÂMBULO', 'DOCUMENTO']);
/** A preamble is only "operative" when it carries an amount or a date; a bare "1º TERMO ADITIVO AO CONTRATO Nº ..." is not. */
const OPERATIVE = /R\$\s*\d|\d{2}\/\d{2}\/\d{4}/;

/**
 * Deterministic keyword retrieval of the clauses that may answer a question. The AI only phrases an answer from
 * THESE clauses, so the sources shown to the user never depend on the model.
 *
 * Score = title (2) + body (1) per question word, plus a boost when the word names the DOCUMENT itself (its type,
 * 2, or file name, 1): "valor do 1º termo aditivo" must favour clauses of the addendum, not only the preamble that
 * repeats those words. The boost never creates a candidate: a clause needs at least one title/body match, so an
 * unrelated question still retrieves nothing (anti-hallucination). A preamble without an amount or a date counts half.
 */
export function retrieveClauses(question: string, documents: LocatedDocument[], k = 3): RetrievedClause[] {
  const q = tokens(question);
  if (!q.length) return [];
  const out: RetrievedClause[] = [];
  for (const doc of documents) {
    const type = normalize(doc.type.replace(/_/g, ' '));
    const file = normalize(doc.fileName.replace(/[_.\-]/g, ' '));
    const docBoost = q.reduce((sum, t) => sum + (type.includes(t) ? 2 : file.includes(t) ? 1 : 0), 0);
    for (const clause of doc.clauses) {
      const title = normalize(clause.title);
      const body = normalize(clause.text);
      let content = 0;
      for (const t of q) content += (title.includes(t) ? 2 : 0) + (body.includes(t) ? 1 : 0);
      if (content === 0) continue;
      let score = content + docBoost;
      if (PREAMBLE_REFS.has(clause.ref) && !OPERATIVE.test(clause.text)) score = Math.floor(score / 2);
      if (score > 0) out.push({ score, documentId: doc.id, documentType: doc.type, fileName: doc.fileName, ref: clause.ref, title: clause.title, text: clause.text });
    }
  }
  return out.sort((a, b) => b.score - a.score || a.documentId - b.documentId || a.ref.localeCompare(b.ref)).slice(0, k);
}
