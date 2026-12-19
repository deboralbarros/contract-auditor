import { addDays, formatBrDate } from '../parsing/dates';
import { formatBrl } from '../format/labels';
import { PriceVersion } from '../pricing/price-versions';
import { Cents, IsoDate } from '../types';
import { ContractTerms } from './contract-terms';

export type EventType = 'START' | 'ADDENDUM_VALUE' | 'EXTENSION' | 'SUSPENSION' | 'EARLY_TERMINATION' | 'PRICE_CHANGE';

export interface TimelineEvent {
  type: EventType;
  effectiveFrom: IsoDate;
  effectiveTo: IsoDate | null;
  title: string;
  description: string;
  amountCents: Cents | null;
  source: string;
  evidence: Record<string, unknown>;
}

export interface TimelineInput {
  terms: ContractTerms;
  addendum1Cents: Cents | null;
  addendum2Cents: Cents | null;
  versions: PriceVersion[];
  /** Optional lookup of a supporting document by amount (informational evidence only). */
  addendumEvidence?: (amountCents: Cents) => Record<string, unknown> | undefined;
}

/**
 * Consolidated legal timeline. Values are UI text (pt-BR). Financial addenda carry NO effective date in the source
 * columns: the date is read from the addendum text when it states one (`dateBasis: STATED_IN_TEXT`); otherwise the
 * addendum is placed at the contract start and flagged `dateBasis: ASSUMED_FROM_START`, i.e. needs human review.
 */
export function buildTimelineEvents(input: TimelineInput): TimelineEvent[] {
  const { terms } = input;
  const out: TimelineEvent[] = [];
  const d = formatBrDate;

  if (terms.startDate)
    out.push({
      type: 'START',
      effectiveFrom: terms.startDate,
      effectiveTo: terms.originalEnd,
      title: 'Início da vigência',
      description: terms.originalEnd ? `Vigência original de ${d(terms.startDate)} a ${d(terms.originalEnd)}.` : `Início em ${d(terms.startDate)}.`,
      amountCents: terms.ceilingCents - terms.addendaCents,
      source: 'tb_contratos_mestre.dt_inicio_orig',
      evidence: {},
    });

  ([[1, input.addendum1Cents], [2, input.addendum2Cents]] as const).forEach(([n, cents]) => {
    if (!cents || !terms.startDate) return;
    const term = terms.addenda.find((a) => a.n === n);
    const stated = term?.dateBasis === 'STATED_IN_TEXT' && term.effectiveFrom;
    const reason = term?.review === 'MALFORMED_DATE' ? ' O texto traz uma data inválida.' : term?.review === 'CONFLICTING_DATES' ? ' O texto traz datas conflitantes.' : term?.review === 'BEFORE_CONTRACT_START' ? ' A data declarada é anterior ao início do contrato.' : '';
    out.push({
      type: 'ADDENDUM_VALUE',
      effectiveFrom: stated ? term.effectiveFrom! : terms.startDate,
      effectiveTo: null,
      title: `Aditivo financeiro ${n}`,
      description: stated
        ? `Acréscimo de ${formatBrl(cents)} ao teto, com efeitos a partir de ${d(term.effectiveFrom!)} (data declarada no texto do aditivo).`
        : `Acréscimo de ${formatBrl(cents)} ao teto. Data de efeito não informada, requer revisão humana; considerado vigente desde o início.${reason}`,
      amountCents: cents,
      source: `tb_contratos_mestre.vl_aditivo_${n}`,
      // NOT_STATED keeps the original evidence shape; ASSUMED_FROM_START always means "needs human review".
      evidence: {
        dateBasis: stated ? 'STATED_IN_TEXT' : 'ASSUMED_FROM_START',
        ...(stated ? { statedPhrase: term!.statedPhrase } : {}),
        ...(!stated && term && term.review !== 'NOT_STATED' ? { reviewReason: term.review, ...(term.statedPhrase ? { statedPhrase: term.statedPhrase } : {}) } : {}),
        ...(input.addendumEvidence?.(cents) ?? {}),
      },
    });
  });

  if (terms.extensionEnd && terms.originalEnd && terms.extensionEnd > terms.originalEnd)
    out.push({
      type: 'EXTENSION',
      effectiveFrom: addDays(terms.originalEnd, 1),
      effectiveTo: terms.extensionEnd,
      title: 'Prorrogação de prazo',
      description: `Prazo prorrogado até ${d(terms.extensionEnd)}${terms.addendaCents === 0 ? ', sem acréscimo de verba' : ''}.`,
      amountCents: null,
      source: 'tb_contratos_mestre.dt_prorrogacao_fim',
      evidence: {},
    });

  for (const s of terms.suspensions)
    out.push({
      type: 'SUSPENSION',
      effectiveFrom: s.from,
      effectiveTo: s.to,
      title: 'Suspensão',
      description: `Execução suspensa de ${d(s.from)} a ${d(s.to)}.`,
      amountCents: null,
      source: 'tb_contratos_mestre.ds_obs_juridica',
      evidence: {},
    });

  if (terms.terminationCutoff)
    out.push({
      type: 'EARLY_TERMINATION',
      effectiveFrom: terms.terminationCutoff,
      effectiveTo: null,
      title: 'Encerramento antecipado',
      description: `Data de corte em ${d(terms.terminationCutoff)}. Serviços executados até o corte podem ser faturados depois.`,
      amountCents: null,
      source: 'tb_contratos_mestre.ds_obs_juridica',
      evidence: {},
    });

  const byItem = new Map<string, PriceVersion[]>();
  for (const v of input.versions) byItem.set(v.itemCode, [...(byItem.get(v.itemCode) ?? []), v]);
  for (const [item, list] of byItem) {
    const sorted = [...list].sort((a, b) => a.validFrom.localeCompare(b.validFrom));
    sorted.slice(1).forEach((v, i) =>
      out.push({
        type: 'PRICE_CHANGE',
        effectiveFrom: v.validFrom,
        effectiveTo: v.validTo,
        title: `Reajuste da LPU (${item})`,
        description: `${item}: ${formatBrl(sorted[i].unitCents)} → ${formatBrl(v.unitCents)} a partir de ${d(v.validFrom)} (aditivo ${v.addendumNo}).`,
        amountCents: v.unitCents,
        source: 'tb_itens_lpu_origem',
        evidence: {},
      }),
    );
  }

  return out.sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom) || a.type.localeCompare(b.type) || a.title.localeCompare(b.title));
}
