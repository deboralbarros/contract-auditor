import { categoryLabel, formatBrl } from '../format/labels';

export interface DraftFacts {
  contract: { code: string; category: string; regional: string };
  exception: { ruleCode: string; title: string; summary: string; impactCents: number };
  calcMemory: { label: string; value: string }[];
  clause: { ref: string; title: string; fileName: string; text: string } | null;
}

export const NO_AI_LABEL = 'Gerado sem IA';

/**
 * Deterministic notification draft. Used as the FALLBACK when the AI is unavailable (header marks it as generated
 * without AI) and as the base text of the mock provider. Pure: same facts, same text.
 */
export function renderNotificationDraft(facts: DraftFacts, options: { withoutAi: boolean }): string {
  const { contract, exception, calcMemory, clause } = facts;
  const lines: string[] = [];
  if (options.withoutAi) lines.push(`[${NO_AI_LABEL.toUpperCase()}: modelo padrão determinístico, a IA estava indisponível]`, '');
  lines.push(
    `MINUTA DE NOTIFICAÇÃO — Contrato ${contract.code}`,
    '',
    'Prezados,',
    '',
    `Na auditoria do contrato ${contract.code} (categoria ${categoryLabel(contract.category)}, regional ${contract.regional}) foi identificada a seguinte ocorrência: ${exception.title}.`,
    '',
    exception.summary,
    '',
    'Memória de cálculo:',
    ...calcMemory.map((s) => `- ${s.label}: ${s.value}`),
    '',
  );
  if (clause) lines.push(`Fundamento contratual (${clause.ref}${clause.title ? `, ${clause.title}` : ''} — ${clause.fileName}):`, `«${clause.text}»`, '');
  lines.push(
    `Impacto financeiro apurado: ${formatBrl(exception.impactCents)}.`,
    '',
    'Solicitamos a manifestação formal de V. Sas. e a regularização, com a documentação de suporte, no prazo a ser definido pelo gestor do contrato.',
    '',
    'Atenciosamente,',
    'Auditoria Contratual',
    '',
    '(Minuta sujeita à revisão e aprovação humana antes de qualquer envio.)',
  );
  return lines.join('\n');
}
