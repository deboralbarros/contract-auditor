import { billedByBulletin, brl, day, dedupe, num } from '../helpers';
import { priceOn } from '../../pricing/price-versions';
import { RULE } from '../general-rules';
import { AuditRule, CategoryPack, Finding } from '../types';

/**
 * Shared by the categories that deflate by SLA (LIMPEZA, TI_SERVICOS): the source stores the RAW SLA (no deflators). When the SLA is below target, the amount due must be
 * reduced by the deflator. The deflator table comes from the effective config (`slaDeflators`), set per category pack: a PREMISE (the brief only states the 98% target).
 */
export const slaDeflator: AuditRule = {
  code: RULE.SLA_DEFLATOR_NOT_APPLIED,
  description: 'Raw SLA below target but the invoice was not reduced by the applicable deflator.',
  evaluate(ctx) {
    const out: Finding[] = [];
    const billed = billedByBulletin(ctx);
    for (const b of ctx.measurements) {
      if (b.slaPct >= ctx.config.slaTargetPct) continue;
      const bill = billed.get(b.boletimId);
      const version = priceOn(ctx.prices, b.itemCode, b.executionDate);
      if (!bill || !version) continue;
      const tier = ctx.config.slaDeflators.find((d) => b.slaPct >= d.minPctInclusive)!;
      const base = Math.round(Math.round(b.qty * 100) * version.unitCents / 100);
      const deflator = Math.round((base * tier.deflatorPct) / 100);
      const expected = base - deflator;
      if (bill.netCents <= expected) continue;
      const impact = bill.netCents - expected;
      out.push({
        ruleCode: RULE.SLA_DEFLATOR_NOT_APPLIED,
        severity: 'HIGH',
        contractCode: ctx.contract.code,
        boletimId: b.boletimId,
        lineIds: bill.lineIds,
        title: 'Deflator de SLA não aplicado',
        summary: `Boletim ${b.boletimId}: SLA de ${num(b.slaPct)}% (meta ${ctx.config.slaTargetPct}%); faturado ${brl(bill.netCents)}, devido ${brl(expected)}.`,
        impactCents: impact,
        calcMemory: [
          { label: 'SLA bruto atingido', value: `${num(b.slaPct)}% (meta ${ctx.config.slaTargetPct}%)` },
          { label: 'Faixa de deflator (premissa)', value: `${tier.deflatorPct}% para SLA a partir de ${tier.minPctInclusive}%` },
          { label: 'Base', value: `${num(b.qty)} × ${brl(version.unitCents)} (vigente em ${day(b.executionDate)}) = ${brl(base)}` },
          { label: 'Deflator', value: `${tier.deflatorPct}% × ${brl(base)} = ${brl(deflator)}` },
          { label: 'Valor devido', value: brl(expected) },
          { label: 'Valor faturado líquido', value: brl(bill.netCents) },
          { label: 'Diferença', value: brl(impact) },
        ],
        clauseTopic: 'SLA',
        dedupeKey: dedupe(RULE.SLA_DEFLATOR_NOT_APPLIED, ctx.contract.code, b.boletimId),
      } satisfies Finding);
    }
    return out;
  },
};

