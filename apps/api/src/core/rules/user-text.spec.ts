import { categoryLabel } from '../format/labels';
import { createSourceClient } from '../../infra/source-client';
import { SourceReader } from '../../ingestion/source-reader';
import { buildPrompt } from '../../modules/ai/prompts';
import { renderNotificationDraft } from '../notification/draft-template';
import { buildTimelineEvents } from '../timeline/timeline-events';
import { buildRuleContext } from './context';
import { createDefaultEngine } from './engine';

/**
 * Guard for texts a person reads: drafts, prompts, finding titles/summaries/memory and timeline events, for EVERY
 * seed contract. Fails on raw cents, raw category codes and known English words. Needs `docker compose up -d db`.
 */
const TODAY = '2026-12-19';
const prisma = createSourceClient('postgresql://app:app@localhost:5440/auditor');
const reader = new SourceReader(prisma);
const engine = createDefaultEngine();
afterAll(() => prisma.$disconnect());

const FORBIDDEN: [string, RegExp][] = [
  ['raw cents', /centavos?\b/i],
  ['raw category code', /\b(LIMPEZA|ENGENHARIA|TI_SERVICOS)\b/],
  ['English text', /\b(without|mentioned|parseable|unparsed|invalid|missing|overlapping|wins|between|cut-off|early termination|suspension|addendum|required date|has two prices)\b/i],
];
const problems = (text: string) => FORBIDDEN.filter(([, re]) => re.test(text)).map(([name]) => name);

describe('user-facing texts of the seed', () => {
  it('the guard itself rejects what it is meant to reject', () => {
    expect(problems('impacto de 4160000 centavos')).toEqual(['raw cents']);
    expect(problems('categoria TI_SERVICOS')).toEqual(['raw category code']);
    expect(problems('Suspension mentioned without a parseable date range')).toEqual(['English text']);
    expect(problems('Impacto de R$ 41.600,00, categoria TI / Serviços')).toEqual([]);
  });

  it('no draft, prompt, finding or timeline event shows cents, category codes or English', async () => {
    const offenders: string[] = [];
    let findingsSeen = 0;
    for (const code of await reader.listContractCodes()) {
      const input = await reader.loadAuditInput(code, TODAY);
      const ctx = buildRuleContext(input);
      const check = (where: string, text: string) => {
        const p = problems(text);
        if (p.length) offenders.push(`${code} ${where}: ${p.join(', ')} -> ${text.slice(0, 120)}`);
      };

      for (const f of engine.run(ctx)) {
        findingsSeen++;
        check(`${f.ruleCode} title`, f.title);
        check(`${f.ruleCode} summary`, f.summary);
        f.calcMemory.forEach((c) => check(`${f.ruleCode} memory "${c.label}"`, `${c.label}: ${c.value}`));
        const facts = { contract: { code, category: input.contract.category, regional: input.contract.regional }, exception: { ruleCode: f.ruleCode, title: f.title, summary: f.summary, impactCents: f.impactCents }, calcMemory: f.calcMemory, clause: null };
        check(`${f.ruleCode} draft`, renderNotificationDraft(facts, { withoutAi: false }));
        check(`${f.ruleCode} fallback draft`, renderNotificationDraft(facts, { withoutAi: true }));
        const prompt = buildPrompt({ task: 'DRAFT', facts });
        check(`${f.ruleCode} prompt`, prompt.user);
        expect(prompt.user).toContain(categoryLabel(input.contract.category));
        expect(prompt.user).toMatch(/Impacto financeiro: -?R\$ [\d.]+,\d{2}/);
      }

      const events = buildTimelineEvents({ terms: ctx.terms, addendum1Cents: input.contract.addendum1Cents, addendum2Cents: input.contract.addendum2Cents, versions: ctx.prices });
      events.forEach((e) => check(`event ${e.type}`, `${e.title} ${e.description}`));
    }
    expect(findingsSeen).toBeGreaterThan(0);
    expect(offenders).toEqual([]);
  });
});
