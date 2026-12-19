import { LocatedClause, LocatedDocument } from './clause-locator';

const STOPWORDS = new Set(['para', 'como', 'qual', 'quais', 'quando', 'este', 'esta', 'esse', 'essa', 'sobre', 'pelo', 'pela', 'dos', 'das', 'uma', 'com', 'que', 'tem', 'foi', 'ser', 'sao', 'nos', 'nas', 'por', 'contrato', 'existe']);

const normalize = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const tokens = (s: string): string[] => [...new Set(normalize(s).split(/[^a-z0-9]+/).filter((t) => t.length > 2 && !STOPWORDS.has(t)))];

export interface RetrievedClause extends LocatedClause {
  score: number;
}

/**
 * Deterministic keyword retrieval of the clauses that may answer a question. The AI only phrases an answer from
 * THESE clauses, so the sources shown to the user never depend on the model.
 */
export function retrieveClauses(question: string, documents: LocatedDocument[], k = 3): RetrievedClause[] {
  const q = tokens(question);
  if (!q.length) return [];
  const out: RetrievedClause[] = [];
  for (const doc of documents) {
    for (const clause of doc.clauses) {
      const title = normalize(clause.title);
      const body = normalize(clause.text);
      let score = 0;
      for (const t of q) score += (title.includes(t) ? 2 : 0) + (body.includes(t) ? 1 : 0);
      if (score > 0)
        out.push({ score, documentId: doc.id, documentType: doc.type, fileName: doc.fileName, ref: clause.ref, title: clause.title, text: clause.text });
    }
  }
  return out.sort((a, b) => b.score - a.score || a.documentId - b.documentId || a.ref.localeCompare(b.ref)).slice(0, k);
}
