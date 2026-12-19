import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { AuthModule } from './auth/auth.module';
import { DomainExceptionFilter } from './common/domain-exception.filter';
import { HealthController } from './health.controller';
import { DatabaseModule } from './infra/audit-db';
import { AiModule } from './modules/ai/ai.module';
import { ContractsController } from './modules/contracts/contracts.controller';
import { ContractsService } from './modules/contracts/contracts.service';
import { DecisionService } from './modules/decisions/decision.service';
import { DraftsController } from './modules/drafts/drafts.controller';
import { DraftsService } from './modules/drafts/drafts.service';
import { ExceptionsController } from './modules/exceptions/exceptions.controller';
import { ExceptionsService } from './modules/exceptions/exceptions.service';

@Module({
  imports: [DatabaseModule, AuthModule, AiModule],
  controllers: [HealthController, ExceptionsController, DraftsController, ContractsController],
  providers: [ExceptionsService, ContractsService, DecisionService, DraftsService, { provide: APP_FILTER, useClass: DomainExceptionFilter }],
})
export class AppModule {}
