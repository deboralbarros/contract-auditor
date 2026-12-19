import { IsoDate } from '../types';
import { Movement } from './balance';

export interface Measurement {
  boletimId: number;
  contractCode: string;
  itemCode: string;
  executionDate: IsoDate; // competence
  approvalDate: IsoDate; // operational approval, may be after the invoice
  qty: number;
  slaPct: number;
}

export interface InvoiceLink {
  lineId: number;
  boletimId: number | null;
  match: 'EXPLICIT' | 'INFERRED' | 'NONE';
}

/**
 * Links invoice lines to field bulletins. Explicit `id_boletim_ref` wins. A FATURA with a NULL reference
 * (invoice issued before the bulletin) is inferred by: same contract, bulletin not yet referenced, same quantity,
 * executed on or before the invoice date; the earliest execution is taken. Each bulletin is consumed once.
 * ESTORNO without reference stays unmatched (reported by rules, never guessed).
 */
export function linkInvoicesToBulletins(measurements: Measurement[], movements: Movement[]): InvoiceLink[] {
  const referenced = new Set(movements.filter((m) => m.boletimId != null).map((m) => m.boletimId as number));
  const known = new Set(measurements.map((b) => b.boletimId));
  const taken = new Set<number>();

  return [...movements]
    .sort((a, b) => a.issueDate.localeCompare(b.issueDate) || a.lineId - b.lineId)
    .map((m): InvoiceLink => {
      if (m.boletimId != null) {
        return known.has(m.boletimId) ? { lineId: m.lineId, boletimId: m.boletimId, match: 'EXPLICIT' } : { lineId: m.lineId, boletimId: null, match: 'NONE' };
      }
      if (m.type !== 'FATURA') return { lineId: m.lineId, boletimId: null, match: 'NONE' };
      const candidate = measurements
        .filter(
          (b) =>
            b.contractCode === m.contractCode &&
            !referenced.has(b.boletimId) &&
            !taken.has(b.boletimId) &&
            b.qty === m.qty &&
            b.executionDate <= m.issueDate,
        )
        .sort((a, b) => a.executionDate.localeCompare(b.executionDate) || a.boletimId - b.boletimId)[0];
      if (!candidate) return { lineId: m.lineId, boletimId: null, match: 'NONE' };
      taken.add(candidate.boletimId);
      return { lineId: m.lineId, boletimId: candidate.boletimId, match: 'INFERRED' };
    });
}
