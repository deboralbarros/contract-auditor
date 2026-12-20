import { categoryLabel, dateBR, money } from '@/lib/format';

export type ContractSummaryData = { category: string; regional: string; startDate: string; effectiveEnd: string; ceilingCents: number; addendaCents: number };

/**
 * One line under the contract code. `ceilingCents` from the API is the EFFECTIVE ceiling (initial + addenda), so the
 * initial ceiling is derived by subtracting the addenda; "teto vigente" is the ceiling in force on the competence date.
 */
export function ContractSummary({ contract: c, ceilingInForceCents }: { contract: ContractSummaryData; ceilingInForceCents: number }) {
  return (
    <p className="muted">
      {categoryLabel(c.category)} · {c.regional} · vigência {dateBR(c.startDate)} a {dateBR(c.effectiveEnd)} · teto inicial {money(c.ceilingCents - c.addendaCents)} · aditivos {money(c.addendaCents)} · teto vigente {money(ceilingInForceCents)}
    </p>
  );
}
