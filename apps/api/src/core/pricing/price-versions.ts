import { addDays, formatBrDate } from '../parsing/dates';
import { Cents, DataIssue, IsoDate } from '../types';

export interface RawPriceRow {
  itemCode: string;
  unitCents: Cents;
  startDate: IsoDate;
  endDate: IsoDate | null; // frequently NULL in the source even after a newer price exists
  addendumNo: number;
}

export interface PriceVersion {
  itemCode: string;
  unitCents: Cents;
  validFrom: IsoDate;
  /** Resolved end (inclusive). null only for the last, open-ended version. */
  validTo: IsoDate | null;
  addendumNo: number;
}

/**
 * Resolves the temporal chain of unit prices per item. A NULL `dt_fim_vigencia` means "until the day before the
 * next version starts". The competence date (execution date) is what selects the version, so a retroactive
 * adjustment correctly applies to services executed before it was registered.
 */
export function resolvePriceVersions(rows: RawPriceRow[]): { versions: PriceVersion[]; issues: DataIssue[] } {
  const issues: DataIssue[] = [];
  const versions: PriceVersion[] = [];
  const byItem = new Map<string, RawPriceRow[]>();
  for (const r of rows) byItem.set(r.itemCode, [...(byItem.get(r.itemCode) ?? []), r]);

  for (const [item, list] of byItem) {
    const sorted = [...list].sort((a, b) => a.startDate.localeCompare(b.startDate) || a.addendumNo - b.addendumNo);
    // Same start date twice: the later addendum wins, the earlier is dropped and reported.
    const chain: RawPriceRow[] = [];
    for (const row of sorted) {
      const last = chain[chain.length - 1];
      if (last && last.startDate === row.startDate) {
        issues.push({ code: 'PRICE_DUPLICATE_START', field: item, message: `Item ${item} tem dois preços com início em ${formatBrDate(row.startDate)}; prevalece o do aditivo ${row.addendumNo}` });
        chain[chain.length - 1] = row;
      } else chain.push(row);
    }
    chain.forEach((row, i) => {
      const next = chain[i + 1];
      let validTo: IsoDate | null = null;
      if (next) {
        const dayBefore = addDays(next.startDate, -1);
        validTo = dayBefore;
        if (row.endDate && row.endDate > dayBefore)
          issues.push({ code: 'PRICE_OVERLAP', field: item, message: `Item ${item}: o preço vigente desde ${formatBrDate(row.startDate)} termina em ${formatBrDate(row.endDate)}, mas se sobrepõe à versão seguinte, que começa em ${formatBrDate(next.startDate)}` });
        else if (row.endDate && row.endDate < dayBefore) {
          issues.push({ code: 'PRICE_GAP', field: item, message: `Item ${item}: sem preço entre ${formatBrDate(row.endDate)} e ${formatBrDate(next.startDate)}` });
          validTo = row.endDate;
        }
      } else validTo = row.endDate;
      versions.push({ itemCode: item, unitCents: row.unitCents, validFrom: row.startDate, validTo, addendumNo: row.addendumNo });
    });
  }
  return { versions, issues };
}

/** The price in force for `itemCode` on the competence date, or null (no price / gap / before first version). */
export function priceOn(versions: PriceVersion[], itemCode: string, date: IsoDate): PriceVersion | null {
  return (
    versions.find((v) => v.itemCode === itemCode && date >= v.validFrom && (v.validTo === null || date <= v.validTo)) ?? null
  );
}
