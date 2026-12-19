import { DraftFacts, NO_AI_LABEL, renderNotificationDraft } from './draft-template';

const facts: DraftFacts = {
  contract: { code: 'CT-2024-0101', category: 'LIMPEZA', regional: 'SUL' },
  exception: { ruleCode: 'PRICE_MISMATCH', title: 'Preço cobrado abaixo da LPU vigente', summary: 'Item LMP-001: cobrado R$ 5,00, vigente R$ 5,60.', impactCents: 600000 },
  calcMemory: [{ label: 'Preço cobrado', value: 'R$ 5,00' }, { label: 'Preço vigente', value: 'R$ 5,60' }],
  clause: { ref: 'CLÁUSULA SEGUNDA', title: 'DO REAJUSTE', fileName: 'aditivo1.pdf', text: 'CLÁUSULA SEGUNDA – DO REAJUSTE. Preços reajustados em 12%.' },
};

describe('renderNotificationDraft', () => {
  it('marks the fallback as generated without AI, at the very top', () => {
    const text = renderNotificationDraft(facts, { withoutAi: true });
    expect(text.split('\n')[0]).toContain(NO_AI_LABEL.toUpperCase());
  });
  it('does not carry the label when AI text is wanted', () => expect(renderNotificationDraft(facts, { withoutAi: false })).not.toContain(NO_AI_LABEL.toUpperCase()));
  it('quotes the clause literally and lists the calculation memory and the impact', () => {
    const text = renderNotificationDraft(facts, { withoutAi: false });
    expect(text).toContain('«CLÁUSULA SEGUNDA – DO REAJUSTE. Preços reajustados em 12%.»');
    expect(text).toContain('- Preço vigente: R$ 5,60');
    expect(text).toContain('R$ 6.000,00');
  });
  it('works without a located clause and is deterministic', () => {
    const noClause = { ...facts, clause: null };
    expect(renderNotificationDraft(noClause, { withoutAi: true })).not.toContain('Fundamento contratual');
    expect(renderNotificationDraft(facts, { withoutAi: true })).toBe(renderNotificationDraft(facts, { withoutAi: true }));
  });
  it('always says it needs human approval', () => expect(renderNotificationDraft(facts, { withoutAi: false })).toContain('aprovação humana'));
});
