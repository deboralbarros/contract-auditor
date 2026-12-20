import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { DraftStatus } from '../../../generated/audit/client';

export class DraftDto {
  id: string;
  exceptionId: string;
  status: DraftStatus;
  content: string;
  /** False when the AI failed and the deterministic template was used. */
  generatedByAi: boolean;
  /** "Gerado sem IA" when `generatedByAi` is false, otherwise null. @example Gerado sem IA */
  label: string | null;
  /** True when a person edited the text before approving. */
  edited: boolean;
  model: string;
  /** @example AI_UNAVAILABLE */
  error: string | null;
  createdAt: string;
  approvedAt: string | null;
  approvedBy: string | null;
}

export class ApproveDraftDto {
  /** @example 3f6c1b9e-6e1f-4f0a-9c1b-2d3e4f5a6b7c */
  @IsUUID()
  draftId: string;

  /**
   * Final text if the reviewer edited the draft; omit to approve it as is.
   * @example Prezados, identificamos divergência de preço no boletim 1042. Solicitamos esclarecimentos em 5 dias úteis.
   */
  @IsOptional() @IsString() @MaxLength(8000)
  content?: string;
}

export class StreamDraftQuery {
  @ApiPropertyOptional({ enum: ['true', 'false'], example: 'true', description: 'Com `true`, ignora a minuta já gerada por IA e cria uma nova (a anterior fica no histórico). Padrão: reaproveita a minuta existente para os mesmos fatos e o mesmo modelo.' })
  @IsOptional()
  @IsIn(['true', 'false'])
  force?: string;
}
