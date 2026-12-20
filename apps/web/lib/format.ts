const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** Money travels as integer cents; this is the only place it becomes text. */
export const money = (cents: number | null | undefined): string => (cents == null ? '—' : brl.format(cents / 100));

/** ISO `YYYY-MM-DD` (or full ISO) to `DD/MM/YYYY` without going through Date, so no timezone can shift the day. */
export const dateBR = (iso: string | null | undefined): string => {
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
};

export const SEVERITY: Record<string, string> = { CRITICAL: 'Crítica', HIGH: 'Alta', MEDIUM: 'Média', LOW: 'Baixa' };
export const STATUS: Record<string, string> = { OPEN: 'Aberta', APPROVED: 'Aprovada', REJECTED: 'Rejeitada', SUPERSEDED: 'Superada' };
export const ROLE: Record<string, string> = { REGIONAL_AUDITOR: 'Auditor regional', REGIONAL_MANAGER: 'Gestor regional', CORPORATE_AUDITOR: 'Auditor corporativo' };
export const REASONS: Record<string, string> = {
  FALSE_POSITIVE: 'Falso positivo',
  MISSING_DOCUMENT: 'Documento ausente',
  RULE_NOT_APPLICABLE: 'Regra não se aplica',
  DATA_ERROR: 'Erro nos dados de origem',
  OTHER: 'Outro (explicar)',
};
export const EVENT_TYPE: Record<string, string> = { START: 'Vigência', SUSPENSION: 'Suspensão', TERMINATION: 'Rescisão', ADDENDUM: 'Aditivo', PRICE: 'Preço' };

/** Rule and category codes are API identifiers; the UI shows these labels (the code is still what is sent). */
export const RULE: Record<string, string> = {
  PRICE_MISMATCH: 'Preço divergente da LPU',
  PRICE_NOT_FOUND: 'Preço não encontrado',
  EXECUTION_DURING_SUSPENSION: 'Execução durante suspensão',
  EXECUTION_AFTER_TERMINATION: 'Execução após rescisão',
  EXECUTION_OUT_OF_TERM: 'Execução fora da vigência',
  BALANCE_EXCEEDED: 'Saldo do contrato estourado',
  REVERSAL_EXCEEDS_INVOICE: 'Estorno acima da fatura',
  MISSING_BULLETIN: 'Fatura sem boletim',
  QUANTITY_EXCEEDS_MEASURED: 'Quantidade acima da medida',
  SLA_DEFLATOR_NOT_APPLIED: 'Deflator de SLA não aplicado',
  ADDENDUM_LIMIT_EXCEEDED: 'Aditivos acima do limite',
  MANUAL_REVIEW_REQUIRED: 'Revisão manual necessária',
  SUSPENSION_UNPARSED: 'Suspensão não interpretável',
  TERMINATION_UNPARSED: 'Rescisão não interpretável',
  DATA_INVALID: 'Dado de origem inválido',
};
export const CATEGORY: Record<string, string> = { LIMPEZA: 'Limpeza', ENGENHARIA: 'Engenharia', TI_SERVICOS: 'TI / Serviços' };
export const ruleLabel = (code: string) => RULE[code] ?? code;
export const categoryLabel = (code: string) => CATEGORY[code] ?? code;

/** Contract situation on the competence date (`stateAt.status`). Typed as a full Record: a missing value fails to compile. */
export type ExecutionStatusCode = 'IN_FORCE' | 'BEFORE_START' | 'SUSPENDED' | 'AFTER_TERMINATION_CUTOFF' | 'AFTER_END';
export const EXECUTION_STATUS: Record<ExecutionStatusCode, string> = {
  IN_FORCE: 'Vigente',
  BEFORE_START: 'Ainda não iniciado',
  SUSPENDED: 'Suspenso',
  AFTER_TERMINATION_CUTOFF: 'Após a data de corte do encerramento',
  AFTER_END: 'Após o fim da vigência',
};
export const executionStatusLabel = (code: string) => (EXECUTION_STATUS as Record<string, string>)[code] ?? code;

/** GED document types (`clause.documentType`). Typed as a full Record: a missing type fails to compile. */
export type DocumentTypeCode = 'CONTRATO_ORIGINAL' | 'ADITIVO' | 'TERMO_ENCERRAMENTO' | 'ORDEM_SUSPENSAO';
export const DOCUMENT_TYPE: Record<DocumentTypeCode, string> = {
  CONTRATO_ORIGINAL: 'Contrato original',
  ADITIVO: 'Termo aditivo',
  TERMO_ENCERRAMENTO: 'Termo de encerramento',
  ORDEM_SUSPENSAO: 'Ordem de suspensão',
};
/** A type the app does not know yet is shown humanized ("OUTRO_TIPO" → "Outro tipo"), never as the raw code. */
export const documentTypeLabel = (code: string): string =>
  (DOCUMENT_TYPE as Record<string, string>)[code] ?? (code.charAt(0).toUpperCase() + code.slice(1).toLowerCase()).replace(/_/g, ' ');
