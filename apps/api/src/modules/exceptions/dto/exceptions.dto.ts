import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { DecisionOutcome, ExceptionStatus, RejectionReason, Severity } from '../../../generated/audit/client';

export class ListExceptionsQuery {
  /** Page number, starting at 1. @example 1 */
  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page: number = 1;

  /** Items per page. @example 20 */
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100)
  pageSize: number = 20;

  /** @example OPEN */
  @IsOptional() @IsEnum(ExceptionStatus)
  status?: ExceptionStatus;

  /** @example HIGH */
  @IsOptional() @IsEnum(Severity)
  severity?: Severity;

  /** Contract category. @example LIMPEZA */
  @IsOptional() @IsString() @MaxLength(30)
  category?: string;

  /** @example PRICE_MISMATCH */
  @IsOptional() @IsString() @MaxLength(60)
  ruleCode?: string;

  /** @example CT-2024-0101 */
  @IsOptional() @IsString() @MaxLength(20)
  contractCode?: string;
}

export class ExceptionSummaryDto {
  /** @example 3f6c1b9e-6e1f-4f0a-9c1b-2d3e4f5a6b7c */
  id: string;
  /** @example CT-2024-0101 */
  contractCode: string;
  /** @example SUL */
  regional: string;
  /** @example LIMPEZA */
  category: string;
  /** @example PRICE_MISMATCH */
  ruleCode: string;
  severity: Severity;
  status: ExceptionStatus;
  /** @example Preço cobrado abaixo da LPU vigente */
  title: string;
  summary: string;
  /** Financial impact in cents. @example 600000 */
  impactCents: number;
  /** @example 1002 */
  boletimId: number | null;
  /** Optimistic-lock version: send it back as `expectedVersion` when deciding. @example 0 */
  version: number;
  detectedAt: string;
}

export class PagedExceptionsDto {
  items: ExceptionSummaryDto[];
  /** Total matching the filters, across pages. */
  total: number;
  page: number;
  pageSize: number;
}

export class CalcStepDto {
  /** @example Data de execução (competência) */
  label: string;
  /** @example 10/10/2025 */
  value: string;
}

export class LiteralClauseDto {
  documentId: number;
  /** @example ADITIVO */
  documentType: string;
  fileName: string;
  /** @example CLÁUSULA SEGUNDA */
  ref: string;
  /** @example DO REAJUSTE */
  title: string;
  /** Literal text of the clause, exactly as extracted from the GED. */
  text: string;
}

export class InvoiceLineDto {
  lineId: number;
  docNo: string;
  type: string;
  issueDate: string;
  qty: number;
  unitCents: number;
  /** Negative for ESTORNO. */
  signedCents: number;
  boletimId: number | null;
  linkMatch: string;
}

export class MeasurementDto {
  boletimId: number;
  itemCode: string;
  executionDate: string;
  approvalDate: string;
  qty: number;
  slaPct: number;
}

export class FinancialsDto {
  ceilingCents: number;
  consumedCents: number;
  balanceCents: number;
  lines: InvoiceLineDto[];
  measurement: MeasurementDto | null;
}

export class DecisionDto {
  outcome: DecisionOutcome;
  reasonCode: RejectionReason | null;
  comment: string | null;
  contestedRule: string | null;
  decidedBy: string;
  decidedAt: string;
}

export class ExceptionDetailDto extends ExceptionSummaryDto {
  /** Deterministic calculation memory, step by step. */
  calcMemory: CalcStepDto[];
  /** Literal clause that supports the finding (null when none could be located). */
  clause: LiteralClauseDto | null;
  financials: FinancialsDto;
  decision: DecisionDto | null;
}

export class DecideDto {
  /** Obrigatório: `APPROVED` ou `REJECTED`. @example REJECTED */
  @IsEnum(DecisionOutcome, { message: 'O campo "outcome" é obrigatório e deve ser "APPROVED" ou "REJECTED"' })
  outcome: DecisionOutcome;

  /** Required when rejecting. @example FALSE_POSITIVE */
  @IsOptional() @IsEnum(RejectionReason, { message: 'O campo "reasonCode" deve ser um de: FALSE_POSITIVE, MISSING_DOCUMENT, RULE_NOT_APPLICABLE, DATA_ERROR, OTHER' })
  reasonCode?: RejectionReason;

  /** Required (min. 10 characters) when `reasonCode` is OTHER. @example Preço renegociado por e-mail em 12/2025 */
  @IsOptional() @IsString() @MaxLength(2000)
  comment?: string;

  /** Rule the auditor considers wrong; feeds rule tuning. @example PRICE_MISMATCH */
  @IsOptional() @IsString() @MaxLength(60)
  contestedRule?: string;

  /** Version the client saw. A different current version answers 409 STALE_VERSION. @example 0 */
  @IsOptional() @Type(() => Number) @IsInt() @Min(0)
  expectedVersion?: number;
}

export class DecisionResultDto {
  exceptionId: string;
  status: ExceptionStatus;
  /** New version after the decision. */
  version: number;
  decision: DecisionDto;
}

export class IdParam {
  @IsUUID()
  id: string;
}
