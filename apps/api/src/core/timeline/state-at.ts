import { PriceVersion } from '../pricing/price-versions';
import { Cents, DateInterval, IsoDate } from '../types';
import { ceilingOn, ContractTerms, ExecutionStatus, statusOnExecutionDate } from './contract-terms';

export interface StateAt {
  date: IsoDate;
  status: ExecutionStatus;
  ceilingCents: Cents;
  /** The LPU price version in force per item on that competence date. */
  pricesInForce: PriceVersion[];
}

/** "Which contractual version applies to a service executed on `date`?" Pure function over consolidated data. */
export function stateAt(
  terms: Pick<ContractTerms, 'code' | 'startDate' | 'originalEnd' | 'extensionEnd' | 'effectiveEnd' | 'terminationCutoff' | 'suspensions' | 'ceilingCents' | 'addendaCents' | 'issues'> & { addenda?: ContractTerms['addenda'] },
  versions: PriceVersion[],
  date: IsoDate,
): StateAt {
  const inForce = new Map<string, PriceVersion>();
  for (const v of versions) {
    if (date >= v.validFrom && (v.validTo === null || date <= v.validTo)) inForce.set(v.itemCode, v);
  }
  return {
    date,
    status: statusOnExecutionDate(terms as ContractTerms, date),
    ceilingCents: terms.addenda ? ceilingOn({ ...terms, addenda: terms.addenda }, date) : terms.ceilingCents,
    pricesInForce: [...inForce.values()].sort((a, b) => a.itemCode.localeCompare(b.itemCode)),
  };
}

/** Whether an event's interval covers the date (open end = still in force). */
export function coversDate(interval: Pick<DateInterval, 'from'> & { to: IsoDate | null }, date: IsoDate): boolean {
  return date >= interval.from && (interval.to === null || date <= interval.to);
}
