import { computeBalance, Movement } from '../balance/balance';
import { linkInvoicesToBulletins, Measurement } from '../balance/reconciliation';
import { PriceVersion, RawPriceRow, resolvePriceVersions } from '../pricing/price-versions';
import { buildContractTerms, ceilingOn, RawContract } from '../timeline/contract-terms';
import { IsoDate } from '../types';
import { RuleConfig, RuleContext } from './types';

export const DEFAULT_RULE_CONFIG: RuleConfig = {
  missingBulletinGraceDays: 30,
  slaTargetPct: 98,
  slaDeflators: [
    { minPctInclusive: 96, deflatorPct: 3 },
    { minPctInclusive: 93, deflatorPct: 7 },
    { minPctInclusive: 0, deflatorPct: 12 },
  ],
  addendumLimitPct: 25,
  priceToleranceCentsPerUnit: 0,
};

export interface AuditInput {
  contract: RawContract & { category: string; regional: string };
  priceRows: RawPriceRow[];
  measurements: Measurement[];
  movements: Movement[];
  today: IsoDate;
  config?: Partial<RuleConfig>;
}

/** Assembles everything the rules need from normalised source data. Pure. */
export function buildRuleContext(input: AuditInput): RuleContext {
  const terms = buildContractTerms(input.contract);
  const { versions, issues } = resolvePriceVersions(input.priceRows);
  return {
    contract: { code: input.contract.code, category: input.contract.category, regional: input.contract.regional },
    terms,
    prices: versions as PriceVersion[],
    priceIssues: issues,
    measurements: input.measurements,
    movements: input.movements,
    links: linkInvoicesToBulletins(input.measurements, input.movements),
    balance: computeBalance(terms.ceilingCents, input.movements, (date) => ceilingOn(terms, date)),
    today: input.today,
    config: { ...DEFAULT_RULE_CONFIG, ...input.config },
    configOverrides: input.config ?? {},
  };
}
