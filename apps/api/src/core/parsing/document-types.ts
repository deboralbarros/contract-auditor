/** Every `tp_documento` the GED can hold. The web app must have a pt-BR label for each (parity test). */
export const DOCUMENT_TYPES = ['CONTRATO_ORIGINAL', 'ADITIVO', 'TERMO_ENCERRAMENTO', 'ORDEM_SUSPENSAO'] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];
