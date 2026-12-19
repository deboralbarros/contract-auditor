import { Clause, ClauseTopicName, TOPIC_PATTERNS } from './clauses';

export interface LocatedDocument {
  id: number;
  type: string;
  fileName: string;
  uploadedAt: string;
  clauses: Clause[];
}

export interface LocatedClause {
  documentId: number;
  documentType: string;
  fileName: string;
  ref: string;
  title: string;
  /** Literal text, untouched. */
  text: string;
}

/** Which kinds of document are the best source for each topic (most specific first). */
const DOC_PRIORITY: Record<ClauseTopicName, string[]> = {
  SUSPENSION: ['ORDEM_SUSPENSAO', 'CONTRATO_ORIGINAL', 'ADITIVO'],
  TERMINATION: ['TERMO_ENCERRAMENTO', 'CONTRATO_ORIGINAL', 'ADITIVO'],
  TERM: ['ADITIVO', 'TERMO_ENCERRAMENTO', 'CONTRATO_ORIGINAL'],
  PRICE: ['ADITIVO', 'CONTRATO_ORIGINAL'],
  VALUE: ['ADITIVO', 'CONTRATO_ORIGINAL'],
  ADDENDUM: ['ADITIVO', 'CONTRATO_ORIGINAL'],
  SLA: ['CONTRATO_ORIGINAL', 'ADITIVO'],
  BILLING: ['CONTRATO_ORIGINAL', 'ADITIVO'],
  REVERSAL: ['CONTRATO_ORIGINAL', 'ADITIVO'],
};

/**
 * Finds the literal clause that supports a finding. Preference: document type for the topic, then a title match
 * over a text match, then the most recent upload. Deterministic keyword matching; no AI.
 */
export function locateClause(topic: ClauseTopicName, documents: LocatedDocument[]): LocatedClause | null {
  const pattern = TOPIC_PATTERNS[topic];
  const priority = DOC_PRIORITY[topic];
  const candidates: { score: number; rank: number; uploadedAt: string; doc: LocatedDocument; clause: Clause }[] = [];

  for (const doc of documents) {
    const rank = priority.indexOf(doc.type);
    for (const clause of doc.clauses) {
      if (clause.ref === 'PREÂMBULO') continue;
      const score = pattern.test(clause.title) ? 2 : pattern.test(clause.text) ? 1 : 0;
      if (score > 0) candidates.push({ score, rank: rank === -1 ? 99 : rank, uploadedAt: doc.uploadedAt, doc, clause });
    }
  }
  candidates.sort((a, b) => a.rank - b.rank || b.score - a.score || b.uploadedAt.localeCompare(a.uploadedAt) || a.doc.id - b.doc.id);
  const best = candidates[0];
  return best
    ? { documentId: best.doc.id, documentType: best.doc.type, fileName: best.doc.fileName, ref: best.clause.ref, title: best.clause.title, text: best.clause.text }
    : null;
}
