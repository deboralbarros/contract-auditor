import { signedCents } from '../balance/balance';
import { statusOnExecutionDate } from '../timeline/contract-terms';
import { addDays } from '../parsing/dates';
import { priceOn } from '../pricing/price-versions';
import { findExcessiveReversals } from '../balance/balance';
import { billedByBulletin, brl, day, dedupe, num } from './helpers';
import { AuditRule, Finding } from './types';

export const RULE = {
  DATA_INVALID: 'DATA_INVALID',
  MANUAL_REVIEW_REQUIRED: 'MANUAL_REVIEW_REQUIRED',
  EXECUTION_OUT_OF_TERM: 'EXECUTION_OUT_OF_TERM',
  EXECUTION_DURING_SUSPENSION: 'EXECUTION_DURING_SUSPENSION',
  EXECUTION_AFTER_TERMINATION: 'EXECUTION_AFTER_TERMINATION',
  PRICE_MISMATCH: 'PRICE_MISMATCH',
  PRICE_NOT_FOUND: 'PRICE_NOT_FOUND',
  BALANCE_EXCEEDED: 'BALANCE_EXCEEDED',
  QUANTITY_EXCEEDS_MEASURED: 'QUANTITY_EXCEEDS_MEASURED',
  REVERSAL_EXCEEDS_INVOICE: 'REVERSAL_EXCEEDS_INVOICE',
  MISSING_BULLETIN: 'MISSING_BULLETIN',
  SLA_DEFLATOR_NOT_APPLIED: 'SLA_DEFLATOR_NOT_APPLIED',
  ADDENDUM_LIMIT_EXCEEDED: 'ADDENDUM_LIMIT_EXCEEDED',
} as const;

const ISSUE_LABEL: Record<string, string> = {
  INVALID_DATE: 'Data inválida ou ausente',
  SUSPENSION_UNPARSED: 'Suspensão mencionada sem período interpretável',
  TERMINATION_UNPARSED: 'Encerramento antecipado sem data de corte interpretável',
  PRICE_OVERLAP: 'Versões de preço sobrepostas',
  PRICE_GAP: 'Lacuna entre versões de preço',
  PRICE_DUPLICATE_START: 'Dois preços com o mesmo início',
};

const dataQuality: AuditRule = {
  code: RULE.DATA_INVALID,
  description: 'Source data that cannot be interpreted deterministically (invalid dates, price chain anomalies, unparseable legal text).',
  evaluate(ctx) {
    const out: Finding[] = [];
    for (const issue of [...ctx.terms.issues, ...ctx.priceIssues]) {
      const review = issue.code === 'SUSPENSION_UNPARSED' || issue.code === 'TERMINATION_UNPARSED';
      const ruleCode = review ? RULE.MANUAL_REVIEW_REQUIRED : RULE.DATA_INVALID;
      out.push({
        ruleCode,
        severity: review ? 'MEDIUM' : 'HIGH',
        contractCode: ctx.contract.code,
        boletimId: null,
        lineIds: [],
        title: review ? 'Cláusula jurídica não interpretável: revisão manual' : 'Dado de origem inválido',
        summary: issue.message,
        impactCents: 0,
        calcMemory: [
          { label: 'Campo de origem', value: issue.field },
          { label: 'Ocorrência', value: ISSUE_LABEL[issue.code] ?? issue.code },
          { label: 'Tratamento', value: 'O sistema não presume valores: os cálculos dependentes ficam pendentes até a decisão humana.' },
        ],
        clauseTopic: review ? (issue.code === 'SUSPENSION_UNPARSED' ? 'SUSPENSION' : 'TERMINATION') : 'TERM',
        dedupeKey: dedupe(ruleCode, ctx.contract.code, issue.code, issue.field, issue.message),
      });
    }
    return out;
  },
};

const executionInTerm: AuditRule = {
  code: RULE.EXECUTION_OUT_OF_TERM,
  description: 'Billed services executed outside the contract validity, during a suspension, or after the early-termination cut-off. Uses the execution (competence) date.',
  evaluate(ctx) {
    if (!ctx.terms.startDate || !ctx.terms.effectiveEnd) return []; // data-quality rule reports it
    const out: Finding[] = [];
    const billed = billedByBulletin(ctx);
    for (const b of ctx.measurements) {
      const bill = billed.get(b.boletimId);
      if (!bill || bill.netCents <= 0) continue;
      const status = statusOnExecutionDate(ctx.terms, b.executionDate);
      if (status === 'IN_FORCE') continue;
      const map = {
        SUSPENDED: [RULE.EXECUTION_DURING_SUSPENSION, 'Serviço executado durante a suspensão do contrato', 'SUSPENSION'],
        AFTER_TERMINATION_CUTOFF: [RULE.EXECUTION_AFTER_TERMINATION, 'Serviço executado após a data de corte do encerramento', 'TERMINATION'],
        AFTER_END: [RULE.EXECUTION_OUT_OF_TERM, 'Serviço executado após o fim da vigência', 'TERM'],
        BEFORE_START: [RULE.EXECUTION_OUT_OF_TERM, 'Serviço executado antes do início da vigência', 'TERM'],
      } as const;
      const [ruleCode, title, topic] = map[status];
      const memory = [
        { label: 'Boletim', value: String(b.boletimId) },
        { label: 'Data de execução (competência)', value: day(b.executionDate) },
        { label: 'Vigência efetiva', value: `${day(ctx.terms.startDate)} a ${day(ctx.terms.effectiveEnd)}` },
      ];
      if (ctx.terms.suspensions.length)
        memory.push({ label: 'Suspensões', value: ctx.terms.suspensions.map((s) => `${day(s.from)} a ${day(s.to)}`).join('; ') });
      if (ctx.terms.terminationCutoff) memory.push({ label: 'Data de corte', value: day(ctx.terms.terminationCutoff) });
      memory.push({ label: 'Valor líquido faturado', value: brl(bill.netCents) });
      out.push({
        ruleCode,
        severity: 'HIGH',
        contractCode: ctx.contract.code,
        boletimId: b.boletimId,
        lineIds: bill.lineIds,
        title,
        summary: `${title}: execução em ${day(b.executionDate)}, faturado ${brl(bill.netCents)}.`,
        impactCents: bill.netCents,
        calcMemory: memory,
        clauseTopic: topic,
        dedupeKey: dedupe(ruleCode, ctx.contract.code, b.boletimId),
      });
    }
    return out;
  },
};

const priceAtExecution: AuditRule = {
  code: RULE.PRICE_MISMATCH,
  description: 'Unit price charged differs from the LPU price in force on the execution date.',
  evaluate(ctx) {
    const out: Finding[] = [];
    const bulletins = new Map(ctx.measurements.map((b) => [b.boletimId, b]));
    const linkOf = new Map(ctx.links.map((l) => [l.lineId, l.boletimId]));
    for (const m of ctx.movements) {
      if (m.type !== 'FATURA') continue;
      const boletimId = linkOf.get(m.lineId) ?? null;
      const b = boletimId != null ? bulletins.get(boletimId) : undefined;
      if (!b) continue;
      const version = priceOn(ctx.prices, b.itemCode, b.executionDate);
      if (!version) {
        out.push({
          ruleCode: RULE.PRICE_NOT_FOUND,
          severity: 'MEDIUM',
          contractCode: ctx.contract.code,
          boletimId: b.boletimId,
          lineIds: [m.lineId],
          title: 'Sem preço vigente na data de execução',
          summary: `Item ${b.itemCode} não possui preço na LPU em ${day(b.executionDate)}.`,
          impactCents: 0,
          calcMemory: [
            { label: 'Item', value: b.itemCode },
            { label: 'Data de execução', value: day(b.executionDate) },
            { label: 'Preço cobrado', value: brl(m.unitCents) },
          ],
          clauseTopic: 'PRICE',
          dedupeKey: dedupe(RULE.PRICE_NOT_FOUND, ctx.contract.code, m.lineId),
        });
        continue;
      }
      if (version.unitCents === m.unitCents) continue;
      const diff = m.unitCents - version.unitCents;
      const tolerance = ctx.config.priceToleranceCentsPerUnit;
      if (Math.abs(diff) <= tolerance) continue;
      const impact = Math.abs(Math.round(Math.round(m.qty * 100) * diff) / 100);
      const over = diff > 0;
      out.push({
        ruleCode: RULE.PRICE_MISMATCH,
        severity: over ? 'HIGH' : 'MEDIUM',
        contractCode: ctx.contract.code,
        boletimId: b.boletimId,
        lineIds: [m.lineId],
        title: over ? 'Preço cobrado acima da LPU vigente' : 'Preço cobrado abaixo da LPU vigente',
        summary: `Item ${b.itemCode}: cobrado ${brl(m.unitCents)}, vigente em ${day(b.executionDate)} ${brl(version.unitCents)} (diferença de ${brl(impact)}).`,
        impactCents: impact,
        calcMemory: [
          { label: 'Item', value: b.itemCode },
          { label: 'Data de execução (competência)', value: day(b.executionDate) },
          { label: 'Versão da LPU vigente', value: `${brl(version.unitCents)} desde ${day(version.validFrom)}${version.validTo ? ` até ${day(version.validTo)}` : ''} (aditivo ${version.addendumNo})` },
          { label: 'Preço cobrado', value: brl(m.unitCents) },
          ...(tolerance > 0 ? [{ label: 'Tolerância de arredondamento (premissa)', value: `${brl(tolerance)} por unidade; a diferença a excede` }] : []),
          { label: 'Quantidade faturada', value: num(m.qty) },
          { label: 'Diferença', value: `${num(m.qty)} × (${brl(m.unitCents)} − ${brl(version.unitCents)}) = ${brl(impact)}` },
        ],
        clauseTopic: 'PRICE',
        dedupeKey: dedupe(RULE.PRICE_MISMATCH, ctx.contract.code, m.lineId),
      });
    }
    return out;
  },
};

const balanceCeiling: AuditRule = {
  code: RULE.BALANCE_EXCEEDED,
  description: 'Cumulative billing (invoices minus reversals) above the effective ceiling (initial + addenda).',
  evaluate(ctx) {
    const breach = ctx.balance.firstBreach;
    if (!breach) return [];
    const line = ctx.movements.find((m) => m.lineId === breach.lineId)!;
    const initial = ctx.terms.ceilingCents - ctx.terms.addendaCents;
    const currentOverrun = Math.max(ctx.balance.consumedCents - ctx.terms.ceilingCents, 0);
    // The breach can predate an addendum that raised the ceiling later: the whole amount may be covered NOW, but the
    // billing happened above the ceiling in force at the time. Then the impact is the excess at that moment.
    const coveredLater = currentOverrun === 0 && (ctx.balance.ceilingAtFirstBreachCents ?? ctx.terms.ceilingCents) < ctx.terms.ceilingCents;
    const impact = coveredLater ? breach.excessCents : currentOverrun;
    const addendaMemory = ctx.terms.addenda.map((a) => ({
      label: `Aditivo ${a.n}: ${brl(a.cents)}`,
      value:
        a.dateBasis === 'STATED_IN_TEXT'
          ? `vigente desde ${day(a.effectiveFrom!)} (data declarada no texto do aditivo)`
          : `vigente desde o início do contrato (data de efeito não informada, requer revisão humana${a.review === 'MALFORMED_DATE' ? '; o texto traz uma data inválida' : a.review === 'CONFLICTING_DATES' ? '; o texto traz datas conflitantes' : a.review === 'BEFORE_CONTRACT_START' ? '; a data declarada é anterior ao início do contrato' : ''})`,
    }));
    return [
      {
        ruleCode: RULE.BALANCE_EXCEEDED,
        severity: 'CRITICAL',
        contractCode: ctx.contract.code,
        boletimId: line.boletimId,
        lineIds: [breach.lineId],
        title: 'Saldo contratual excedido',
        summary: coveredLater
          ? `O faturamento acumulado ultrapassou o teto vigente no documento ${line.docNo} (${day(line.issueDate)}), antes da data de efeito de um aditivo; excesso naquele momento de ${brl(breach.excessCents)}.`
          : `O faturamento acumulado ultrapassou o teto no documento ${line.docNo} (${day(line.issueDate)}); excesso atual de ${brl(currentOverrun)}.`,
        impactCents: impact,
        calcMemory: [
          { label: 'Teto inicial', value: brl(initial) },
          { label: 'Aditivos (colunas fixas 1 e 2)', value: brl(ctx.terms.addendaCents) },
          ...addendaMemory,
          { label: 'Teto efetivo', value: brl(ctx.terms.ceilingCents) },
          { label: 'Consumido (faturas − estornos)', value: brl(ctx.balance.consumedCents) },
          { label: 'Saldo atual', value: brl(ctx.balance.balanceCents) },
          { label: 'Excesso atual sobre o teto', value: brl(currentOverrun) },
          { label: 'Lançamento que rompeu o teto', value: `linha ${breach.lineId}, doc ${line.docNo}, ${day(line.issueDate)}: excesso naquele momento de ${brl(breach.excessCents)}` },
          ...(ctx.balance.ceilingAtFirstBreachCents !== null && ctx.balance.ceilingAtFirstBreachCents !== ctx.terms.ceilingCents ? [{ label: 'Teto vigente naquela data', value: brl(ctx.balance.ceilingAtFirstBreachCents) }] : []),
          { label: 'Observação', value: 'vl_saldo_calculado da origem reflete só o saldo inicial e é ignorado.' },
        ],
        clauseTopic: 'VALUE',
        dedupeKey: dedupe(RULE.BALANCE_EXCEEDED, ctx.contract.code),
      },
    ];
  },
};

const quantityVsMeasured: AuditRule = {
  code: RULE.QUANTITY_EXCEEDS_MEASURED,
  description: 'Net billed quantity of a bulletin above the measured quantity.',
  evaluate(ctx) {
    const out: Finding[] = [];
    const billed = billedByBulletin(ctx);
    for (const b of ctx.measurements) {
      const bill = billed.get(b.boletimId);
      if (!bill || bill.netQty <= b.qty) continue;
      const unit = ctx.movements.find((m) => bill.lineIds.includes(m.lineId) && m.type === 'FATURA')?.unitCents ?? 0;
      const excessQty = bill.netQty - b.qty;
      const impact = Math.round(Math.round(excessQty * 100) * unit / 100);
      out.push({
        ruleCode: RULE.QUANTITY_EXCEEDS_MEASURED,
        severity: 'HIGH',
        contractCode: ctx.contract.code,
        boletimId: b.boletimId,
        lineIds: bill.lineIds,
        title: 'Quantidade faturada acima da medida',
        summary: `Boletim ${b.boletimId}: faturado ${num(bill.netQty)}, medido ${num(b.qty)}.`,
        impactCents: impact,
        calcMemory: [
          { label: 'Quantidade medida (campo)', value: num(b.qty) },
          { label: 'Quantidade faturada líquida', value: num(bill.netQty) },
          { label: 'Excesso', value: `${num(excessQty)} × ${brl(unit)} = ${brl(impact)}` },
        ],
        clauseTopic: 'BILLING',
        dedupeKey: dedupe(RULE.QUANTITY_EXCEEDS_MEASURED, ctx.contract.code, b.boletimId),
      });
    }
    return out;
  },
};

const reversalConsistency: AuditRule = {
  code: RULE.REVERSAL_EXCEEDS_INVOICE,
  description: 'ESTORNO (stored positive in the source) larger than what was invoiced for the bulletin.',
  evaluate(ctx) {
    return findExcessiveReversals(ctx.movements).map((r): Finding => {
      const excess = Math.max(r.reversedCents - r.invoicedCents, 0);
      return {
        ruleCode: RULE.REVERSAL_EXCEEDS_INVOICE,
        severity: 'HIGH',
        contractCode: ctx.contract.code,
        boletimId: r.boletimId,
        lineIds: ctx.movements.filter((m) => m.boletimId === r.boletimId).map((m) => m.lineId),
        title: 'Estorno maior que o valor faturado',
        summary: `Boletim ${r.boletimId}: estornado ${brl(r.reversedCents)} sobre faturado ${brl(r.invoicedCents)}.`,
        impactCents: excess,
        calcMemory: [
          { label: 'Faturado no boletim', value: `${brl(r.invoicedCents)} (${num(r.invoicedQty)})` },
          { label: 'Estornado (valor absoluto na origem)', value: `${brl(r.reversedCents)} (${num(r.reversedQty)})` },
          { label: 'Excesso de estorno', value: brl(excess) },
          { label: 'Efeito no saldo', value: 'O estorno reduz o consumo; um estorno indevido infla o saldo disponível.' },
        ],
        clauseTopic: 'REVERSAL',
        dedupeKey: dedupe(RULE.REVERSAL_EXCEEDS_INVOICE, ctx.contract.code, r.boletimId),
      };
    });
  },
};

const missingBulletin: AuditRule = {
  code: RULE.MISSING_BULLETIN,
  description: 'Invoice without a field bulletin after the grace period (invoices may legitimately precede the bulletin).',
  evaluate(ctx) {
    const out: Finding[] = [];
    const lines = new Map(ctx.movements.map((m) => [m.lineId, m]));
    for (const link of ctx.links) {
      if (link.match !== 'NONE') continue;
      const m = lines.get(link.lineId)!;
      if (m.type !== 'FATURA') continue;
      const deadline = addDays(m.issueDate, ctx.config.missingBulletinGraceDays);
      if (ctx.today <= deadline) continue; // still within the grace period
      out.push({
        ruleCode: RULE.MISSING_BULLETIN,
        severity: 'MEDIUM',
        contractCode: ctx.contract.code,
        boletimId: m.boletimId,
        lineIds: [m.lineId],
        title: 'Fatura sem boletim de medição',
        summary: `Documento ${m.docNo} (${brl(signedCents(m))}) emitido em ${day(m.issueDate)} sem boletim correspondente.`,
        impactCents: m.totalCents,
        calcMemory: [
          { label: 'Documento MIRO / linha', value: `${m.docNo} / ${m.lineId}` },
          { label: 'Referência de boletim', value: m.boletimId == null ? 'vazia (fatura antecede o boletim)' : `${m.boletimId} (inexistente)` },
          { label: 'Tentativa de vínculo', value: 'mesmo contrato, mesma quantidade (' + num(m.qty) + '), execução até a emissão: nenhum boletim encontrado' },
          { label: 'Prazo de tolerância', value: `${ctx.config.missingBulletinGraceDays} dias após ${day(m.issueDate)}; auditoria em ${day(ctx.today)}` },
        ],
        clauseTopic: 'BILLING',
        dedupeKey: dedupe(RULE.MISSING_BULLETIN, ctx.contract.code, m.lineId),
      });
    }
    return out;
  },
};

export const GENERAL_RULES: AuditRule[] = [dataQuality, executionInTerm, priceAtExecution, balanceCeiling, quantityVsMeasured, reversalConsistency, missingBulletin];
