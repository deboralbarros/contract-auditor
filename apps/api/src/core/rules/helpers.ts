import { signedCents, signedQty } from '../balance/balance';
import { formatBrDate } from '../parsing/dates';
import { formatBrl } from '../format/labels';
import { Cents, IsoDate } from '../types';
import { RuleContext } from './types';

export interface BilledBulletin {
  boletimId: number;
  netCents: Cents;
  netQty: number;
  lineIds: number[];
}

/** Net billing per bulletin (FATURA minus ESTORNO), using explicit and inferred links. */
export function billedByBulletin(ctx: RuleContext): Map<number, BilledBulletin> {
  const linkOf = new Map(ctx.links.map((l) => [l.lineId, l.boletimId]));
  const out = new Map<number, BilledBulletin>();
  for (const m of ctx.movements) {
    const id = linkOf.get(m.lineId) ?? null;
    if (id == null) continue;
    const b = out.get(id) ?? { boletimId: id, netCents: 0, netQty: 0, lineIds: [] };
    b.netCents += signedCents(m);
    b.netQty += signedQty(m);
    b.lineIds.push(m.lineId);
    out.set(id, b);
  }
  return out;
}

export const brl = formatBrl;
export const day = (d: IsoDate): string => formatBrDate(d);
export const num = (n: number): string => n.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
export const dedupe = (rule: string, contract: string, ...parts: (string | number)[]): string => [rule, contract, ...parts].join(':');
