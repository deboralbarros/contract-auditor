import { Body, Controller, Get, HttpCode, MessageEvent, Param, Post, Sse } from '@nestjs/common';
import { ApiBearerAuth, ApiConflictResponse, ApiForbiddenResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiProduces, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { Observable } from 'rxjs';
import { AuthUser } from '../../auth/auth.types';
import { CurrentUser, RequireAbility } from '../../auth/decorators';
import { IdParam } from '../exceptions/dto/exceptions.dto';
import { ApproveDraftDto, DraftDto } from './dto/drafts.dto';
import { DraftsService } from './drafts.service';

@ApiTags('drafts')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Token ausente, inválido ou expirado' })
@ApiNotFoundResponse({ description: 'Exceção inexistente ou de outra regional (indistinguíveis)' })
@Controller('exceptions')
export class DraftsController {
  constructor(private readonly service: DraftsService) {}

  @Sse(':id/draft/stream')
  @RequireAbility('read', 'Exception')
  @ApiProduces('text/event-stream')
  @ApiOperation({
    summary: 'Minuta de notificação por streaming (SSE)',
    description:
      'Eventos: `status` (GENERATING/CACHED), `chunk` ({text}), `reset` (descarte o texto parcial), `fallback` ({label}) e `done` ({draftId, status, content, generatedByAi, label}). ' +
      'O stream SEMPRE termina em `done`: `READY` (IA) ou `FALLBACK` (modelo determinístico rotulado "Gerado sem IA"). Uma falha da IA nunca vira erro HTTP. Os dados financeiros vêm de `GET /exceptions/:id`, que não depende deste stream.',
  })
  @ApiOkResponse({
    description: 'Eventos SSE: `status`, `chunk` {text}, `reset`, `fallback` {label, reason} e `done` {draftId, status, content, generatedByAi, label}.',
    content: { 'text/event-stream': { schema: { type: 'string', example: 'event: chunk\ndata: {"text":"MINUTA DE NOTIFICAÇÃO..."}\n\n' } } },
  })
  @ApiForbiddenResponse({ description: 'Papel sem permissão de leitura' })
  stream(@CurrentUser() user: AuthUser, @Param() { id }: IdParam): Promise<Observable<MessageEvent>> {
    return this.service.openStream(user, id);
  }

  @Get(':id/draft')
  @RequireAbility('read', 'Exception')
  @ApiOperation({ summary: 'Última minuta da exceção', description: 'Retorna `null` quando ainda não existe minuta.' })
  @ApiOkResponse({ type: DraftDto })
  @ApiForbiddenResponse({ description: 'Papel sem permissão de leitura' })
  latest(@CurrentUser() user: AuthUser, @Param() { id }: IdParam): Promise<DraftDto | null> {
    return this.service.latest(user, id);
  }

  @Post(':id/draft/approve')
  @HttpCode(200)
  @ApiOperation({ summary: 'Aprovação humana da minuta', description: 'Somente gestor. Registra o texto final (opcionalmente editado). Nada é enviado: a aprovação só registra a decisão.' })
  @ApiOkResponse({ type: DraftDto })
  @ApiForbiddenResponse({ description: 'Papel sem permissão para aprovar minutas' })
  @ApiConflictResponse({ description: 'Minuta já aprovada ou ainda em geração' })
  approve(@CurrentUser() user: AuthUser, @Param() { id }: IdParam, @Body() dto: ApproveDraftDto): Promise<DraftDto> {
    return this.service.approve(user, id, dto);
  }
}
