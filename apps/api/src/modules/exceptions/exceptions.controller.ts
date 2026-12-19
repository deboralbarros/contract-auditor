import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiConflictResponse, ApiForbiddenResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse, ApiUnprocessableEntityResponse } from '@nestjs/swagger';
import { AuthUser } from '../../auth/auth.types';
import { CurrentUser, RequireAbility } from '../../auth/decorators';
import { DecideDto, DecisionResultDto, ExceptionDetailDto, IdParam, ListExceptionsQuery, PagedExceptionsDto } from './dto/exceptions.dto';
import { ExceptionsService } from './exceptions.service';

@ApiTags('exceptions')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Token ausente, inválido ou expirado' })
@Controller('exceptions')
export class ExceptionsController {
  constructor(private readonly service: ExceptionsService) {}

  @Get()
  @RequireAbility('read', 'Exception')
  @ApiOperation({ summary: 'Lista exceções de auditoria', description: 'Retorna apenas exceções da regional do usuário (corporativo vê todas). O escopo é aplicado na consulta ao banco.' })
  @ApiOkResponse({ type: PagedExceptionsDto })
  @ApiForbiddenResponse({ description: 'Papel sem permissão de leitura' })
  list(@CurrentUser() user: AuthUser, @Query() query: ListExceptionsQuery): Promise<PagedExceptionsDto> {
    return this.service.list(user, query);
  }

  @Get(':id')
  @RequireAbility('read', 'Exception')
  @ApiOperation({ summary: 'Detalhe da exceção', description: 'Memória de cálculo determinística, cláusula literal, dados financeiros e decisão (se houver).' })
  @ApiOkResponse({ type: ExceptionDetailDto })
  @ApiForbiddenResponse({ description: 'Papel sem permissão de leitura' })
  @ApiNotFoundResponse({ description: 'Não existe, ou pertence a outra regional (as duas situações são indistinguíveis)' })
  detail(@CurrentUser() user: AuthUser, @Param() { id }: IdParam): Promise<ExceptionDetailDto> {
    return this.service.detail(user, id);
  }

  @Post(':id/decision')
  @ApiOperation({
    summary: 'Decisão humana: aprovar ou rejeitar',
    description: 'Aprovar exige papel de gestor; rejeitar exige motivo estruturado (`reasonCode`; `OTHER` exige comentário). Concorrência: lock otimista por `expectedVersion` e uma única decisão por exceção.',
  })
  @ApiOkResponse({ type: DecisionResultDto })
  @ApiForbiddenResponse({ description: 'O papel não pode executar esta decisão (ex.: auditor aprovando, corporativo decidindo)' })
  @ApiNotFoundResponse({ description: 'Não existe, ou pertence a outra regional' })
  @ApiConflictResponse({ description: '`ALREADY_DECIDED` ou `STALE_VERSION`' })
  @ApiUnprocessableEntityResponse({ description: 'Motivo de rejeição ausente ou inconsistente' })
  decide(@CurrentUser() user: AuthUser, @Param() { id }: IdParam, @Body() dto: DecideDto): Promise<DecisionResultDto> {
    return this.service.decide(user, id, dto);
  }
}
