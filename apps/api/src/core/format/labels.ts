/**
 * Single place for user-facing labels of API identifiers, used by every text the API composes (drafts, prompts,
 * Q&A facts, findings). Money formatting lives next to it: `formatBrl` is the only way cents become text.
 * The web app mirrors CATEGORY_LABEL in `apps/web/lib/format.ts`; `labels-parity.spec.ts` fails if they diverge.
 */
export { formatBrl } from '../parsing/money';

export const CATEGORY_LABEL: Record<string, string> = { LIMPEZA: 'Limpeza', ENGENHARIA: 'Engenharia', TI_SERVICOS: 'TI / Serviços' };

/** Readable category; an unknown code is shown as is rather than hidden. */
export const categoryLabel = (code: string): string => CATEGORY_LABEL[code] ?? code;
