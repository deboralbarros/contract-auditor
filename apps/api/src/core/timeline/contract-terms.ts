import { parseBrDate } from '../parsing/dates';
import { maxDate, minDate } from '../parsing/dates';
import { parseLegalNotes } from '../parsing/legal-notes';
import { DataIssue, DateInterval, IsoDate } from '../types';
import { Cents } from '../types';

/** Raw contract master row, with money already converted to cents. */
export interface RawContract {
  code: string;
  startText: string;
  endText: string;
  extensionEndText: string | null;
  ceilingInitialCents: Cents;
  addendum1Cents: Cents | null;
  addendum2Cents: Cents | null;
  legalNotes: string | null;
}

export interface ContractTerms {
  code: string;
  startDate: IsoDate | null;
  originalEnd: IsoDate | null;
  extensionEnd: IsoDate | null;
  /** max(original end, extension end), capped by the early-termination cut-off. */
  effectiveEnd: IsoDate | null;
  /** initial ceiling + addendum 1 + addendum 2 (NULL = 0). */
  ceilingCents: Cents;
  addendaCents: Cents;
  suspensions: DateInterval[];
  terminationCutoff: IsoDate | null;
  issues: DataIssue[];
}

export function buildContractTerms(raw: RawContract): ContractTerms {
  const issues: DataIssue[] = [];
  const date = (field: string, text: string | null, required: boolean): IsoDate | null => {
    if (text == null || text.trim() === '') {
      if (required) issues.push({ code: 'INVALID_DATE', field, message: `Missing required date in ${field}` });
      return null;
    }
    const iso = parseBrDate(text);
    if (!iso) issues.push({ code: 'INVALID_DATE', field, message: `Invalid date "${text}" in ${field}` });
    return iso;
  };

  const startDate = date('dt_inicio_orig', raw.startText, true);
  const originalEnd = date('dt_fim_orig', raw.endText, true);
  const extensionEnd = date('dt_prorrogacao_fim', raw.extensionEndText, false);
  const notes = parseLegalNotes(raw.legalNotes);
  issues.push(...notes.issues);

  let effectiveEnd: IsoDate | null = null;
  const lastEnd = originalEnd && extensionEnd ? maxDate(originalEnd, extensionEnd) : (extensionEnd ?? originalEnd);
  if (lastEnd) effectiveEnd = notes.terminationCutoff ? minDate(lastEnd, notes.terminationCutoff) : lastEnd;

  const addendaCents = (raw.addendum1Cents ?? 0) + (raw.addendum2Cents ?? 0);
  return {
    code: raw.code,
    startDate,
    originalEnd,
    extensionEnd,
    effectiveEnd,
    ceilingCents: raw.ceilingInitialCents + addendaCents,
    addendaCents,
    suspensions: notes.suspensions,
    terminationCutoff: notes.terminationCutoff,
    issues,
  };
}

export type ExecutionStatus =
  | 'IN_FORCE'
  | 'BEFORE_START'
  | 'SUSPENDED'
  | 'AFTER_TERMINATION_CUTOFF'
  | 'AFTER_END';

/**
 * Whether a service executed on `executionDate` (competence date, NOT invoice or approval date) was covered.
 * Order matters: a residual invoice issued after the cut-off is fine as long as the EXECUTION was before it.
 */
export function statusOnExecutionDate(terms: ContractTerms, executionDate: IsoDate): ExecutionStatus {
  if (terms.startDate && executionDate < terms.startDate) return 'BEFORE_START';
  if (terms.suspensions.some((s) => executionDate >= s.from && executionDate <= s.to)) return 'SUSPENDED';
  if (terms.terminationCutoff && executionDate > terms.terminationCutoff) return 'AFTER_TERMINATION_CUTOFF';
  const end = terms.extensionEnd && terms.originalEnd ? maxDate(terms.extensionEnd, terms.originalEnd) : (terms.extensionEnd ?? terms.originalEnd);
  if (end && executionDate > end) return 'AFTER_END';
  return 'IN_FORCE';
}
