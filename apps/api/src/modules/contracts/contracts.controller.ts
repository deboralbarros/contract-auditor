import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiForbiddenResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiServiceUnavailableResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { AuthUser } from '../../auth/auth.types';
import { CurrentUser, RequireAbility } from '../../auth/decorators';
import { ContractsService } from './contracts.service';
import { AskDto, AskResponseDto, CodeParam, ContractTimelineDto, TimelineQuery } from './dto/contracts.dto';

@ApiTags('contracts')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Token ausente, inválido ou expirado' })
@ApiForbiddenResponse({ description: 'Papel sem permissão para esta operação' })
@ApiNotFoundResponse({ description: 'Contrato inexistente ou de outra regional (indistinguíveis)' })
@Controller('contracts')
export class ContractsController {
  constructor(private readonly service: ContractsService) {}

  @Get(':code/timeline')
  @RequireAbility('read', 'Contract')
  @ApiOperation({ summary: 'Linha do tempo jurídica consolidada', description: 'Eventos (início, aditivos, prorrogação, suspensão, encerramento, reajustes) e a versão vigente na competência `at`.' })
  @ApiOkResponse({ type: ContractTimelineDto })
  timeline(@CurrentUser() user: AuthUser, @Param() { code }: CodeParam, @Query() { at }: TimelineQuery): Promise<ContractTimelineDto> {
    return this.service.timeline(user, code, at);
  }

  @Post(':code/ask')
  @HttpCode(200)
  @RequireAbility('ask', 'Contract')
  @ApiOperation({ summary: 'Pergunta ao assistente sobre o contrato', description: 'Resposta de IA ancorada nas cláusulas do contrato (fontes devolvidas). Sempre rotulada como gerada por IA.' })
  @ApiOkResponse({ type: AskResponseDto })
  @ApiServiceUnavailableResponse({ description: 'IA indisponível; os demais dados continuam acessíveis' })
  ask(@CurrentUser() user: AuthUser, @Param() { code }: CodeParam, @Body() dto: AskDto): Promise<AskResponseDto> {
    return this.service.ask(user, code, dto.question);
  }
}
