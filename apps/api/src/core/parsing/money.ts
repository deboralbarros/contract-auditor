import { Cents } from '../types';

/** Decimal string/number with up to 2 places -> integer cents, without going through float math on the string. */
export function toCents(value: string | number | { toFixed(digits: number): string } | null | undefined): Cents {
  if (value == null) return 0;
  const text = typeof value === 'object' ? value.toFixed(2) : typeof value === 'number' ? value.toFixed(2) : value.trim();
  const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(text);
  if (!m) throw new Error(`Invalid money value: "${text}"`);
  const cents = Number(m[2]) * 100 + Number((m[3] ?? '').padEnd(2, '0') || 0);
  return m[1] === '-' ? -cents : cents;
}

export function formatBrl(cents: Cents): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const reais = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}R$ ${reais},${String(abs % 100).padStart(2, '0')}`;
}

/** qty (2 decimals) x unit price (cents) -> total cents, rounded half away from zero. */
export function lineTotal(qty: number, unitCents: Cents): Cents {
  return Math.round((Math.round(qty * 100) * unitCents) / 100);
}
