import { brl, dedupe, num } from '../helpers';
import { RULE } from '../general-rules';
import { AuditRule, CategoryPack } from '../types';

/** ENGENHARIA: cumulative addenda above a percentage of the initial ceiling. The 25% limit is a PREMISE. */
const addendumLimit: AuditRule = {
  code: RULE.ADDENDUM_LIMIT_EXCEEDED,
  description: 'Sum of financial addenda above the category limit over the initial ceiling.',
  evaluate(ctx) {
    const initial = ctx.terms.ceilingCents - ctx.terms.addendaCents;
    if (initial <= 0 || ctx.terms.addendaCents <= 0) return [];
    const pct = (ctx.terms.addendaCents / initial) * 100;
    if (pct <= ctx.config.addendumLimitPct) return [];
    const allowed = Math.floor((initial * ctx.config.addendumLimitPct) / 100);
    const excess = ctx.terms.addendaCents - allowed;
    return [
      {
        ruleCode: RULE.ADDENDUM_LIMIT_EXCEEDED,
        severity: 'HIGH',
        contractCode: ctx.contract.code,
        boletimId: null,
        lineIds: [],
        title: 'Aditivos acima do limite da categoria',
        summary: `Aditivos somam ${num(pct)}% do teto inicial (limite ${ctx.config.addendumLimitPct}%).`,
        impactCents: excess,
        calcMemory: [
          { label: 'Teto inicial', value: brl(initial) },
          { label: 'Aditivos 1 + 2', value: brl(ctx.terms.addendaCents) },
          { label: 'Percentual acumulado', value: `${num(pct)}%` },
          { label: 'Limite da categoria (premissa)', value: `${ctx.config.addendumLimitPct}% = ${brl(allowed)}` },
          { label: 'Excesso', value: brl(excess) },
        ],
        clauseTopic: 'ADDENDUM',
        dedupeKey: dedupe(RULE.ADDENDUM_LIMIT_EXCEEDED, ctx.contract.code),
      },
    ];
  },
};

export const ENGINEERING_PACK: CategoryPack = { category: 'ENGENHARIA', rules: [addendumLimit] };
