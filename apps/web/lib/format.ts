const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** Money travels as integer cents; this is the only place it becomes text. */
export const money = (cents: number | null | undefined): string => (cents == null ? '—' : brl.format(cents / 100));

/** ISO `YYYY-MM-DD` (or full ISO) to `DD/MM/YYYY` without going through Date, so no timezone can shift the day. */
export const dateBR = (iso: string | null | undefined): string => {
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
};

export const SEVERITY: Record<string, string> = { HIGH: 'Alta', MEDIUM: 'Média', LOW: 'Baixa' };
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
