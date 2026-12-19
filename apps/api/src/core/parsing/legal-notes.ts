import { DataIssue, DateInterval, IsoDate } from '../types';
import { parseBrDate } from './dates';

export interface ParsedLegalNotes {
  suspensions: DateInterval[];
  terminationCutoff: IsoDate | null;
  issues: DataIssue[];
}

const DATE = String.raw`(\d{2}\/\d{2}\/\d{4})`;
const RANGE = new RegExp(`${DATE}\\s*(?:a|até|ate|à)\\s*${DATE}`, 'gi');
const CUTOFF = new RegExp(String.raw`data\s+de\s+corte\s*(?:[:=\-–]|é|em)?\s*${DATE}`, 'i');

/** Sentence split that does not break on numbers such as "R$ 50.000,00" (needs whitespace + capital letter). */
function sentences(text: string): string[] {
  return text.split(/(?<=[.;])\s+(?=[A-ZÀ-Ú])/);
}

/**
 * Deterministic parser for `ds_obs_juridica`. It recognises only well-formed patterns:
 *  - suspension: a sentence mentioning "suspens*" with `DD/MM/YYYY a DD/MM/YYYY`
 *  - early termination: a sentence mentioning "encerramento antecipado" with `data de corte: DD/MM/YYYY`
 * Anything that mentions the topic without a parseable date is reported as an issue for human review.
 * It never guesses and never uses AI.
 */
export function parseLegalNotes(text: string | null | undefined): ParsedLegalNotes {
  const result: ParsedLegalNotes = { suspensions: [], terminationCutoff: null, issues: [] };
  if (!text || !text.trim()) return result;

  for (const sentence of sentences(text)) {
    if (/suspens/i.test(sentence)) {
      const found: DateInterval[] = [];
      for (const m of sentence.matchAll(RANGE)) {
        const from = parseBrDate(m[1]);
        const to = parseBrDate(m[2]);
        if (from && to && from <= to) found.push({ from, to });
      }
      if (found.length) result.suspensions.push(...found);
      else
        result.issues.push({
          code: 'SUSPENSION_UNPARSED',
          field: 'ds_obs_juridica',
          message: `Suspensão mencionada sem um período de datas interpretável: "${sentence.trim()}"`,
        });
    }
  }

  // Termination is decided on the WHOLE text: other sentences may mention "data de corte" without repeating the date.
  if (/encerramento\s+antecipado/i.test(text) || /data\s+de\s+corte/i.test(text)) {
    const m = CUTOFF.exec(text);
    const cutoff = m ? parseBrDate(m[1]) : null;
    if (cutoff) result.terminationCutoff = cutoff;
    else
      result.issues.push({
        code: 'TERMINATION_UNPARSED',
        field: 'ds_obs_juridica',
        message: `Encerramento antecipado mencionado sem uma data de corte interpretável: "${text.trim()}"`,
      });
  }
  return result;
}
