import { DEFAULT_RULE_CONFIG } from './context';
import { GENERAL_RULES } from './general-rules';
import { CLEANING_PACK } from './packs/cleaning.pack';
import { ENGINEERING_PACK } from './packs/engineering.pack';
import { IT_SERVICES_PACK } from './packs/it-services.pack';
import { AuditRule, CategoryPack, Finding, RuleContext } from './types';

/**
 * General rules run for every contract. Category packs add rules and config overrides. A new category is a new
 * pack registered here; the engine and the general rules do not change.
 */
export class AuditEngine {
  private readonly packs = new Map<string, CategoryPack>();

  constructor(private readonly general: AuditRule[] = GENERAL_RULES, packs: CategoryPack[] = []) {
    packs.forEach((p) => this.register(p));
  }

  register(pack: CategoryPack): this {
    if (this.packs.has(pack.category)) throw new Error(`Category pack already registered: ${pack.category}`);
    this.packs.set(pack.category, pack);
    return this;
  }

  rulesFor(category: string): AuditRule[] {
    return [...this.general, ...(this.packs.get(category)?.rules ?? [])];
  }

  /** Config precedence: defaults < pack overrides < caller overrides. */
  run(ctx: RuleContext): Finding[] {
    const overrides = this.packs.get(ctx.contract.category)?.config ?? {};
    const effective: RuleContext = { ...ctx, config: { ...DEFAULT_RULE_CONFIG, ...overrides, ...ctx.configOverrides } };
    return this.rulesFor(ctx.contract.category)
      .flatMap((rule) => rule.evaluate(effective))
      .sort((a, b) => a.dedupeKey.localeCompare(b.dedupeKey));
  }
}

export const createDefaultEngine = (): AuditEngine => new AuditEngine(GENERAL_RULES, [CLEANING_PACK, ENGINEERING_PACK, IT_SERVICES_PACK]);
