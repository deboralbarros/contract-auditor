import { IsoDate } from '../types';

const BR_DATE = /^(\d{2})\/(\d{2})\/(\d{4})$/;

/** Strict `DD/MM/YYYY` -> `YYYY-MM-DD`. Returns null for malformed text or impossible calendar dates (31/02). */
export function parseBrDate(text: string | null | undefined): IsoDate | null {
  if (text == null) return null;
  const m = BR_DATE.exec(text.trim());
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const probe = new Date(Date.UTC(y, mo - 1, d));
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== mo - 1 || probe.getUTCDate() !== d) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

/** `YYYY-MM-DD` -> `DD/MM/YYYY`, for UI and calculation memory. */
export function formatBrDate(date: IsoDate): string {
  const [y, m, d] = date.split('-');
  return `${d}/${m}/${y}`;
}

export function addDays(date: IsoDate, days: number): IsoDate {
  const t = new Date(`${date}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + days);
  return t.toISOString().slice(0, 10);
}

/** Converts a database `Date` (midnight UTC from a DATE column) to ISO. */
export function dbDateToIso(value: Date): IsoDate {
  return value.toISOString().slice(0, 10);
}

export const maxDate = (a: IsoDate, b: IsoDate): IsoDate => (a >= b ? a : b);
export const minDate = (a: IsoDate, b: IsoDate): IsoDate => (a <= b ? a : b);
