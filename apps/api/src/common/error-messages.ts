import { ValidationError } from '@nestjs/common';

/**
 * Every message the API returns to a client (`message` of 4xx/5xx) lives here, in pt-BR. Error CODES (`ALREADY_DECIDED`,
 * `STALE_VERSION`) and field names (`outcome`, `reasonCode`) stay in English: they are identifiers, not prose.
 */
export const ERR = {
  // authentication / authorisation
  invalidCredentials: 'Credenciais inválidas',
  tokenMissing: 'Token ausente',
  tokenInvalid: 'Token inválido ou expirado',
  sessionInvalid: 'Sessão inválida: entre novamente',
  roleForbidden: 'Seu papel não permite esta operação',
  notAuthenticated: 'Não autenticado',
  // resources
  exceptionNotFound: 'Exceção não encontrada',
  contractNotFound: 'Contrato não encontrado',
  draftNotFound: 'Minuta não encontrada',
  routeNotFound: 'Rota não encontrada',
  // domain rules
  alreadyDecided: 'Esta exceção já foi decidida',
  staleVersion: 'A exceção mudou desde que você a abriu; recarregue e tente de novo',
  draftConflict: 'A minuta já foi aprovada ou ainda está sendo gerada',
  approvalWithRejectionData: 'Uma aprovação não pode ter motivo de rejeição nem regra contestada',
  rejectionNeedsReason: 'Uma rejeição exige o campo "reasonCode" (motivo)',
  otherNeedsComment: 'O motivo "OTHER" exige um comentário de pelo menos 10 caracteres',
  // request / infrastructure
  invalidDate: 'Data inválida',
  assistantUnavailable: 'O assistente está indisponível no momento. Tente novamente.',
  internal: 'Erro interno. Tente novamente em instantes.',
  badRequest: 'Requisição inválida',
  malformedBody: 'Corpo da requisição inválido: envie um JSON bem formado',
  forbidden: 'Acesso negado',
  conflict: 'Conflito com o estado atual do recurso',
  unprocessable: 'Não foi possível processar a requisição',
  unavailable: 'Serviço indisponível no momento',
  decisionOutcome: 'O campo "outcome" é obrigatório e deve ser "APPROVED" ou "REJECTED"',
  reasonCodeValues: 'O campo "reasonCode" deve ser um de: FALSE_POSITIVE, MISSING_DOCUMENT, RULE_NOT_APPLICABLE, DATA_ERROR, OTHER',
  atFormat: 'O campo "at" deve estar no formato AAAA-MM-DD',
  unknownField: (field: string) => `O campo "${field}" não é aceito nesta operação`,
} as const;

/** Reason phrases Nest/Express put in `message` when nobody chose one: mapped by status. */
const DEFAULT_BY_STATUS: Record<number, string> = {
  400: ERR.badRequest,
  401: ERR.notAuthenticated,
  403: ERR.forbidden,
  404: ERR.routeNotFound,
  409: ERR.conflict,
  422: ERR.unprocessable,
  503: ERR.unavailable,
};

/**
 * Message of a framework-generated HttpException (unknown route -> "Cannot GET /x", default reason phrases, ...).
 * Messages the API wrote itself (already pt-BR) pass through untouched.
 */
const FRAMEWORK_PHRASES = new Set(['Bad Request', 'Unauthorized', 'Forbidden', 'Forbidden resource', 'Not Found', 'Conflict', 'Unprocessable Entity', 'Service Unavailable', 'Internal server error', 'Payload Too Large']);

export function clientMessage(status: number, message: unknown): string | string[] {
  if (Array.isArray(message)) return message.map(String);
  const text = typeof message === 'string' ? message : '';
  const isFramework = text === '' || /^Cannot [A-Z]+ \//.test(text) || FRAMEWORK_PHRASES.has(text);
  // a plain-string 400 the API did not word itself comes from the body parser (malformed JSON, with its English text)
  if (status === 400 && !isFramework && !(Object.values(ERR) as unknown[]).includes(text)) return ERR.malformedBody;
  if (!isFramework) return text;
  return status >= 500 ? ERR.internal : (DEFAULT_BY_STATUS[status] ?? ERR.badRequest);
}

const num = (text: string, which: 'first' | 'last' = 'last') => (which === 'first' ? /-?\d+/.exec(text)?.[0] : [...text.matchAll(/-?\d+/g)].pop()?.[0]) ?? '';

/** pt-BR wording of the class-validator rules the DTOs use. Custom messages written in a DTO are kept as they are. */
const RULES: Record<string, (field: string, original: string) => string> = {
  isUuid: (f) => `O campo "${f}" deve ser um UUID válido`,
  isEmail: (f) => `O campo "${f}" deve ser um e-mail válido`,
  isString: (f) => `O campo "${f}" deve ser um texto`,
  isInt: (f) => `O campo "${f}" deve ser um número inteiro`,
  min: (f, o) => `O campo "${f}" não pode ser menor que ${num(o)}`,
  max: (f, o) => `O campo "${f}" não pode ser maior que ${num(o)}`,
  minLength: (f, o) => `O campo "${f}" deve ter no mínimo ${num(o)} caracteres`,
  maxLength: (f, o) => `O campo "${f}" deve ter no máximo ${num(o)} caracteres`,
  isEnum: (f, o) => `O campo "${f}" deve ser um de: ${o.split(':').slice(1).join(':').trim() || 'valores permitidos'}`,
  matches: (f) => `O campo "${f}" tem formato inválido`,
  isNotEmpty: (f) => `O campo "${f}" é obrigatório`,
  whitelistValidation: (f) => ERR.unknownField(f),
};

export function validationMessages(errors: ValidationError[]): string[] {
  return errors.flatMap((e) =>
    Object.entries(e.constraints ?? {}).map(([rule, original]) => {
      const custom = !original.startsWith(`${e.property} `) && rule !== 'whitelistValidation';
      if (custom) return original;
      return (RULES[rule] ?? ((f: string) => `O campo "${f}" é inválido`))(e.property, original);
    }),
  );
}

/** Shape of every error body, documented in Swagger. `code` only appears on domain conflicts. */
export class ErrorBodyDto {
  /** @example 422 */
  statusCode: number;
  /** HTTP reason phrase (standard, in English). @example Unprocessable Entity */
  error: string;
  /** Stable identifier of a domain conflict; messages may change, codes do not. @example STALE_VERSION */
  code?: string;
  /** Readable pt-BR message (a list for validation errors). @example Uma rejeição exige o campo "reasonCode" (motivo) */
  message: string | string[];
}
