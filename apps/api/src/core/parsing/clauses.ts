export interface Clause {
  /** e.g. "CLÁUSULA QUARTA" (or "CLÁUSULA ÚNICA"). */
  ref: string;
  /** e.g. "DOS PREÇOS". Empty when the text has no title. */
  title: string;
  /** Literal text of the clause, untouched. */
  text: string;
}

const HEADER = /(CL[ÁA]USULA\s+[A-ZÀ-Ú]+(?:\s+[A-ZÀ-Ú]+)?)(?:\s*[–—-]\s*([A-ZÀ-Ú ]+?)\.)?/g;

/**
 * Splits extracted GED text into clauses at "CLÁUSULA <ordinal> – <TITLE>." headers. The text of each clause is
 * kept literally so the cockpit can quote it. Text before the first header (document title) is returned as a
 * clause with ref "PREÂMBULO". Deterministic; no AI.
 */
export function segmentClauses(content: string): Clause[] {
  const matches = [...content.matchAll(HEADER)];
  if (!matches.length) return content.trim() ? [{ ref: 'DOCUMENTO', title: '', text: content.trim() }] : [];
  const clauses: Clause[] = [];
  const first = matches[0].index ?? 0;
  if (content.slice(0, first).trim()) clauses.push({ ref: 'PREÂMBULO', title: '', text: content.slice(0, first).trim() });
  matches.forEach((m, i) => {
    const start = m.index ?? 0;
    const end = i + 1 < matches.length ? (matches[i + 1].index ?? content.length) : content.length;
    clauses.push({ ref: m[1].replace(/\s+/g, ' ').trim(), title: (m[2] ?? '').trim(), text: content.slice(start, end).replace(/\s*\d+º\s+TERMO\s+ADITIVO\.\s*$/i, '').trim() });
  });
  return clauses;
}

export type ClauseTopicName = 'PRICE' | 'TERM' | 'SUSPENSION' | 'TERMINATION' | 'VALUE' | 'SLA' | 'BILLING' | 'ADDENDUM' | 'REVERSAL';

/** Keyword map used to locate the clause that supports a finding. Ordered by specificity. */
export const TOPIC_PATTERNS: Record<ClauseTopicName, RegExp> = {
  PRICE: /pre[çc]os?|\bLPU\b/i,
  TERM: /vig[êe]ncia|prorroga/i,
  SUSPENSION: /suspens/i,
  TERMINATION: /encerramento|data de corte/i,
  VALUE: /valor global|\bvalor\b|limite/i,
  SLA: /\bSLA\b|n[ií]vel de servi[çc]o/i,
  BILLING: /faturamento|medi[çc][ãa]o/i,
  ADDENDUM: /acr[ée]scimo|aditivo/i,
  REVERSAL: /estorno/i,
};
