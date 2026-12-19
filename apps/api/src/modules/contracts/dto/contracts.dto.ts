import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { IsOptional } from 'class-validator';
import { ERR } from '../../../common/error-messages';

export class TimelineQuery {
  /** Competence date to resolve the contractual version (YYYY-MM-DD). Defaults to the audit date. @example 2025-10-10 */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: ERR.atFormat })
  at?: string;
}

export class CodeParam {
  /** @example CT-2024-0101 */
  @IsString() @MaxLength(20)
  code: string;
}

export class TimelineEventDto {
  /** START | ADDENDUM_VALUE | EXTENSION | SUSPENSION | EARLY_TERMINATION | PRICE_CHANGE @example PRICE_CHANGE */
  type: string;
  /** @example Reajuste da LPU (LMP-001) */
  title: string;
  description: string;
  /** @example 2025-09-01 */
  effectiveFrom: string;
  effectiveTo: string | null;
  amountCents: number | null;
  /** Source column or text the fact came from. @example tb_itens_lpu_origem */
  source: string;
  /** Supporting evidence, e.g. GED document and `dateBasis`. Informational, never used in calculations. */
  evidence: Record<string, unknown>;
  /** Whether this version/event applies on the competence date `at`. */
  inForce: boolean;
}

export class PriceInForceDto {
  itemCode: string;
  unitCents: number;
  validFrom: string;
  validTo: string | null;
  addendumNo: number;
}

export class StateAtDto {
  /** @example IN_FORCE */
  status: 'IN_FORCE' | 'BEFORE_START' | 'SUSPENDED' | 'AFTER_TERMINATION_CUTOFF' | 'AFTER_END';
  ceilingCents: number;
  pricesInForce: PriceInForceDto[];
}

export class TimelineContractDto {
  code: string;
  category: string;
  regional: string;
  startDate: string | null;
  effectiveEnd: string | null;
  ceilingCents: number;
  addendaCents: number;
  /** Data-quality issues found when normalising the source. */
  issues: unknown[];
}

export class ContractTimelineDto {
  contract: TimelineContractDto;
  /** Competence date used to resolve `stateAt` and `events[].inForce`. */
  at: string;
  stateAt: StateAtDto;
  events: TimelineEventDto[];
}

export class AskDto {
  /**
   * Pergunta em linguagem natural sobre o contrato; respondida só com as cláusulas recuperadas.
   */
  @ApiProperty({ example: 'Houve suspensão da execução em 2025?' })
  @IsString() @MinLength(3) @MaxLength(500)
  question: string;
}

export class AskSourceDto {
  documentId: number;
  fileName: string;
  /** @example CLÁUSULA ÚNICA */
  ref: string;
  title: string;
  /** Literal clause text used to ground the answer. */
  text: string;
}

export class AskResponseDto {
  answer: string;
  /** Clauses retrieved deterministically; the model only phrases the answer from these. */
  sources: AskSourceDto[];
  /** Always true: this text is AI-generated and not a legal opinion. */
  generatedByAi: true;
  mode: 'mock' | 'real';
  model: string;
  disclaimer: string;
}
