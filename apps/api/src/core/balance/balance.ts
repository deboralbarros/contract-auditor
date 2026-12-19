import { Cents, IsoDate } from '../types';

export interface Movement {
  lineId: number;
  docNo: string; // nr_doc_miro: repeats across lines
  contractCode: string;
  boletimId: number | null;
  type: 'FATURA' | 'ESTORNO';
  issueDate: IsoDate;
  qty: number;
  unitCents: Cents;
  /** Absolute value as stored in the source (ESTORNO is positive there). */
  totalCents: Cents;
}

/** Applies the sign the source omits: ESTORNO reduces consumption. */
export const signedCents = (m: Movement): Cents => (m.type === 'ESTORNO' ? -m.totalCents : m.totalCents);
export const signedQty = (m: Movement): number => (m.type === 'ESTORNO' ? -m.qty : m.qty);

const chronological = (a: Movement, b: Movement) => a.issueDate.localeCompare(b.issueDate) || a.lineId - b.lineId;

export interface BalanceResult {
  ceilingCents: Cents;
  consumedCents: Cents;
  balanceCents: Cents;
  /** Running consumed amount after each movement, in chronological order (used by the calculation memory). */
  running: { lineId: number; runningCents: Cents }[];
  /** First movement that pushed consumption above the ceiling. */
  firstBreach: { lineId: number; excessCents: Cents } | null;
  /** Ceiling in force on the date of that first breaching movement (differs from `ceilingCents` when addenda have effect dates). */
  ceilingAtFirstBreachCents: Cents | null;
}

/**
 * Balance is always derived from the movements (never trusted from `vl_saldo_calculado`, which holds only the
 * initial value). Pure and idempotent: calling it twice with the same input yields the same result, so
 * concurrent recomputation can never double-count. `ceilingOn` makes the limit depend on the movement date (addenda
 * with a stated effect date); without it the final ceiling applies to every movement.
 */
export function computeBalance(ceilingCents: Cents, movements: Movement[], ceilingOn?: (date: IsoDate) => Cents): BalanceResult {
  const ordered = [...movements].sort(chronological);
  let running = 0;
  let firstBreach: BalanceResult['firstBreach'] = null;
  let ceilingAtBreach: Cents | null = null;
  const trail = ordered.map((m) => {
    running += signedCents(m);
    const limit = ceilingOn ? ceilingOn(m.issueDate) : ceilingCents;
    if (!firstBreach && running > limit) {
      firstBreach = { lineId: m.lineId, excessCents: running - limit };
      ceilingAtBreach = limit;
    }
    return { lineId: m.lineId, runningCents: running };
  });
  return { ceilingCents, consumedCents: running, balanceCents: ceilingCents - running, running: trail, firstBreach, ceilingAtFirstBreachCents: ceilingAtBreach };
}

export interface ReversalCheck {
  boletimId: number;
  invoicedCents: Cents;
  reversedCents: Cents;
  invoicedQty: number;
  reversedQty: number;
}

/** Per bulletin, reversals larger than what was invoiced (value or quantity). */
export function findExcessiveReversals(movements: Movement[]): ReversalCheck[] {
  const acc = new Map<number, ReversalCheck>();
  for (const m of movements) {
    if (m.boletimId == null) continue;
    const c = acc.get(m.boletimId) ?? { boletimId: m.boletimId, invoicedCents: 0, reversedCents: 0, invoicedQty: 0, reversedQty: 0 };
    if (m.type === 'FATURA') {
      c.invoicedCents += m.totalCents;
      c.invoicedQty += m.qty;
    } else {
      c.reversedCents += m.totalCents;
      c.reversedQty += m.qty;
    }
    acc.set(m.boletimId, c);
  }
  return [...acc.values()].filter((c) => c.reversedCents > c.invoicedCents || c.reversedQty > c.invoicedQty);
}
