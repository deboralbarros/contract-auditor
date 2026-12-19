import { IsoDate } from '../types';
import { parseBrDate } from './dates';

/**
 * What an addendum's own text says about WHEN it takes effect. Deterministic, never guesses:
 *  - STATED: exactly one valid calendar date follows an effect phrase ("com efeitos retroativos a", "a partir de").
 *  - NOT_STATED: the text carries no effect phrase with a date.
 *  - UNRELIABLE: a phrase is present but the date is malformed/impossible (31/02, 1/9/25) or the text gives
 *    conflicting dates. Nothing is presumed; a human has to read it.
 * The upload date of the document (dt_upload) is NEVER an input here.
 */
export type AddendumEffect =
  | { status: 'STATED'; date: IsoDate; phrase: string }
  | { status: 'NOT_STATED' }
  | { status: 'UNRELIABLE'; reason: 'MALFORMED_DATE' | 'CONFLICTING_DATES'; phrase: string };

const D = String.raw`(\d{1,2}\/\d{1,2}\/\d{2,4})`;
const PHRASES: RegExp[] = [
  new RegExp(String.raw`efeitos?\s+(?:retroativos?\s+)?(?:a|à|desde|a\s+partir\s+d[eo])\s+${D}`, 'gi'),
  new RegExp(String.raw`retroativ[oa]s?\s+(?:a|à|desde)\s+${D}`, 'gi'),
  new RegExp(String.raw`a\s+partir\s+d[eo]\s+${D}`, 'gi'),
];

export function parseAddendumEffect(text: string | null | undefined): AddendumEffect {
  const flat = (text ?? '').replace(/\s+/g, ' ');
  const hits = new Map<string, string>(); // raw date text -> phrase (a date can be hit by several patterns)
  for (const re of PHRASES) for (const m of flat.matchAll(re)) if (!hits.has(m[1])) hits.set(m[1], m[0]);
  if (hits.size === 0) return { status: 'NOT_STATED' };

  const valid = new Map<IsoDate, string>();
  for (const [raw, phrase] of hits) {
    const iso = parseBrDate(raw);
    if (!iso) return { status: 'UNRELIABLE', reason: 'MALFORMED_DATE', phrase };
    valid.set(iso, phrase);
  }
  if (valid.size > 1) return { status: 'UNRELIABLE', reason: 'CONFLICTING_DATES', phrase: [...valid.values()].join(' | ') };
  const [[date, phrase]] = [...valid];
  return { status: 'STATED', date, phrase };
}

/** Splits a document that holds several addenda ("1º TERMO ADITIVO ... 2º TERMO ADITIVO ...") into its parts. */
export function splitAddenda(content: string): string[] {
  const parts = content.split(/(?=\b\d+º\s+TERMO\s+ADITIVO\b)/i).map((p) => p.trim()).filter(Boolean);
  return parts.length > 0 ? parts : [content];
}

/**
 * Effect of the financial addendum worth `amountText` (e.g. "R$ 150.000,00"): looks only inside the addendum
 * (ADITIVO) part that mentions that amount. No such part -> NOT_STATED.
 */
export function findAddendumEffect(docs: { type: string; content: string }[], amountText: string): AddendumEffect {
  for (const doc of docs) {
    if (doc.type !== 'ADITIVO') continue;
    const part = splitAddenda(doc.content).find((p) => p.includes(amountText));
    if (part) return parseAddendumEffect(part);
  }
  return { status: 'NOT_STATED' };
}
