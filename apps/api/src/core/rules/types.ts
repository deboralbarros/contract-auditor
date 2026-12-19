import { BalanceResult, Movement } from '../balance/balance';
import { InvoiceLink, Measurement } from '../balance/reconciliation';
import { PriceVersion } from '../pricing/price-versions';
import { ContractTerms } from '../timeline/contract-terms';
import { Cents, DataIssue, IsoDate } from '../types';

export type Severity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

/** What part of the legal text supports a finding; the clause locator maps topics to literal clauses. */
export type ClauseTopic = 'PRICE' | 'TERM' | 'SUSPENSION' | 'TERMINATION' | 'VALUE' | 'SLA' | 'BILLING' | 'ADDENDUM' | 'REVERSAL';

/** One line of the deterministic calculation memory shown to the auditor. Text is user-facing (pt-BR). */
export interface CalcStep {
  label: string;
  value: string;
}

export interface Finding {
  ruleCode: string;
  severity: Severity;
  contractCode: string;
  /** Bulletin the finding is about, when applicable. */
  boletimId: number | null;
  /** Invoice lines (tb_faturas_sap.id_linha) involved. */
  lineIds: number[];
  title: string;
  summary: string;
  /** Financial impact in cents (>= 0): amount at risk or overpaid. */
  impactCents: Cents;
  calcMemory: CalcStep[];
  clauseTopic: ClauseTopic;
  /** Stable identity so re-running the audit never duplicates an exception. */
  dedupeKey: string;
}

export interface RuleConfig {
  /** Days an invoice may precede its bulletin before it becomes an alert. PREMISE (not in the brief). */
  missingBulletinGraceDays: number;
  slaTargetPct: number;
  /** Highest threshold first. PREMISE (not in the brief). */
  slaDeflators: { minPctInclusive: number; deflatorPct: number }[];
  /** Max total addenda as % of the initial ceiling. PREMISE (not in the brief). */
  addendumLimitPct: number;
  /** Unit-price difference (cents per unit) tolerated before a price exception is raised. PREMISE; 0 = exact match. */
  priceToleranceCentsPerUnit: number;
}

export interface RuleContext {
  contract: { code: string; category: string; regional: string };
  terms: ContractTerms;
  prices: PriceVersion[];
  priceIssues: DataIssue[];
  measurements: Measurement[];
  movements: Movement[];
  links: InvoiceLink[];
  balance: BalanceResult;
  /** Injected clock: audits are reproducible, never read from the system. */
  today: IsoDate;
  /** Effective config, resolved by the engine: defaults < category pack < `configOverrides`. */
  config: RuleConfig;
  /** Caller-provided overrides (tests, per-tenant tuning). */
  configOverrides: Partial<RuleConfig>;
}

export interface AuditRule {
  code: string;
  description: string;
  evaluate(ctx: RuleContext): Finding[];
}

/** Category-specific rules and overrides, registered without touching the engine. */
export interface CategoryPack {
  category: string;
  rules: AuditRule[];
  config?: Partial<RuleConfig>;
}
