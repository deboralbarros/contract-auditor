import { CategoryPack } from '../types';
import { slaDeflator } from './sla-deflator.rule';

/**
 * TI_SERVICOS. Both rules are PREMISES (none comes from the brief):
 *  1. SLA target 98% with its own, milder deflator table: >= 96% deducts 2%, >= 93% deducts 5%, below that 10%.
 *     Same rule as LIMPEZA (amount due vs amount billed), only the table differs: it is config, not code.
 *  2. Rounding tolerance on price: a charged unit price within R$ 0,01 of the LPU is not an exception. The general
 *     price rule reads `priceToleranceCentsPerUnit` (default 0 = no tolerance), so only this category relaxes it.
 */
export const IT_SERVICES_PACK: CategoryPack = {
  category: 'TI_SERVICOS',
  rules: [slaDeflator],
  config: {
    slaTargetPct: 98,
    slaDeflators: [
      { minPctInclusive: 96, deflatorPct: 2 },
      { minPctInclusive: 93, deflatorPct: 5 },
      { minPctInclusive: 0, deflatorPct: 10 },
    ],
    priceToleranceCentsPerUnit: 1,
  },
};
