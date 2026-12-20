import { AddendumEffect } from '../parsing/addendum-dates';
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
  /** What each addendum text says about its effect date (absent = not looked at = not stated). */
  addendum1Effect?: AddendumEffect;
  addendum2Effect?: AddendumEffect;
  legalNotes: string | null;
}

/** A financial addendum and when it starts to count towards the ceiling. */
export interface AddendumTerm {
  n: 1 | 2;
  cents: Cents;
  /** null = no usable date: counted from the contract start (ASSUMED_FROM_START) and flagged for human review. */
  effectiveFrom: IsoDate | null;
  dateBasis: 'STATED_IN_TEXT' | 'ASSUMED_FROM_START';
  /** Why the date could not be used, when it could not. */
  review: null | 'NOT_STATED' | 'MALFORMED_DATE' | 'CONFLICTING_DATES' | 'BEFORE_CONTRACT_START';
  statedPhrase: string | null;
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
  addenda: AddendumTerm[];
  suspensions: DateInterval[];
  terminationCutoff: IsoDate | null;
  issues: DataIssue[];
}

export function buildContractTerms(raw: RawContract): ContractTerms {
  const issues: DataIssue[] = [];
  const date = (field: string, text: string | null, required: boolean): IsoDate | null => {
    if (text == null || text.trim() === '') {
      if (required) issues.push({ code: 'INVALID_DATE', field, message: `Data obrigatória ausente em ${field}` });
      return null;
    }
    const iso = parseBrDate(text);
    if (!iso) issues.push({ code: 'INVALID_DATE', field, message: `Data inválida "${text}" em ${field}` });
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
  const addenda: AddendumTerm[] = ([[1, raw.addendum1Cents, raw.addendum1Effect], [2, raw.addendum2Cents, raw.addendum2Effect]] as const)
    .filter(([, cents]) => !!cents)
    .map(([n, cents, effect]): AddendumTerm => {
      const e: AddendumEffect = effect ?? { status: 'NOT_STATED' };
      if (e.status === 'STATED') {
        // a date before the contract existed cannot be right: do not presume, ask for review
        if (startDate && e.date < startDate) return { n, cents: cents!, effectiveFrom: null, dateBasis: 'ASSUMED_FROM_START', review: 'BEFORE_CONTRACT_START', statedPhrase: e.phrase };
        return { n, cents: cents!, effectiveFrom: e.date, dateBasis: 'STATED_IN_TEXT', review: null, statedPhrase: e.phrase };
      }
      return { n, cents: cents!, effectiveFrom: null, dateBasis: 'ASSUMED_FROM_START', review: e.status === 'NOT_STATED' ? 'NOT_STATED' : e.reason, statedPhrase: e.status === 'UNRELIABLE' ? e.phrase : null };
    });
  return {
    code: raw.code,
    startDate,
    originalEnd,
    extensionEnd,
    effectiveEnd,
    ceilingCents: raw.ceilingInitialCents + addendaCents,
    addendaCents,
    addenda,
    suspensions: notes.suspensions,
    terminationCutoff: notes.terminationCutoff,
    issues,
  };
}

/** Every status the API can return in `stateAt.status`. The web app must have a pt-BR label for each (parity test). */
export const EXECUTION_STATUSES = ['IN_FORCE', 'BEFORE_START', 'SUSPENDED', 'AFTER_TERMINATION_CUTOFF', 'AFTER_END'] as const;
export type ExecutionStatus = (typeof EXECUTION_STATUSES)[number];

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

/**
 * Ceiling in force on `date`: initial + the addenda already effective that day. An addendum without a usable
 * date counts from the start (the previous behaviour), so contracts without stated dates are unchanged.
 */
export function ceilingOn(terms: Pick<ContractTerms, 'ceilingCents' | 'addendaCents' | 'addenda'>, date: IsoDate): Cents {
  const initial = terms.ceilingCents - terms.addendaCents;
  return initial + terms.addenda.reduce((sum, a) => sum + (a.effectiveFrom === null || a.effectiveFrom <= date ? a.cents : 0), 0);
}

/** The persisted shape of an addendum event (`ContractEvent` of type ADDENDUM_VALUE). */
export interface AddendumEventRow {
  title: string;
  effectiveFrom: IsoDate;
  amountCents: Cents | null;
  evidence: unknown;
}

/**
 * Rebuilds the addenda from what ingestion stored, so a historical query (`?at=`) applies the same date rule as the
 * ingestion: an addendum counts from its STATED date, or from the start when no date was stated (human review).
 */
export function addendaFromEvents(rows: AddendumEventRow[]): AddendumTerm[] {
  return rows
    .map((r, i): AddendumTerm | null => {
      if (!r.amountCents) return null;
      const n = /(\d+)\s*$/.exec(r.title)?.[1] === '2' ? 2 : /(\d+)\s*$/.exec(r.title)?.[1] === '1' ? 1 : i === 0 ? 1 : 2;
      const ev = (r.evidence ?? {}) as { dateBasis?: string; reviewReason?: string; statedPhrase?: string };
      const stated = ev.dateBasis === 'STATED_IN_TEXT';
      return {
        n,
        cents: r.amountCents,
        effectiveFrom: stated ? r.effectiveFrom : null,
        dateBasis: stated ? 'STATED_IN_TEXT' : 'ASSUMED_FROM_START',
        review: stated ? null : ((ev.reviewReason as AddendumTerm['review']) ?? 'NOT_STATED'),
        statedPhrase: ev.statedPhrase ?? null,
      };
    })
    .filter((a): a is AddendumTerm => a !== null);
}
