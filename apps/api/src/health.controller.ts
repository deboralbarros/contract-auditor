import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from './auth/decorators';
import { AuditDb } from './infra/audit-db';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly db: AuditDb) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Liveness e conectividade com o banco' })
  @ApiOkResponse({ schema: { example: { status: 'ok', database: 'up' } } })
  async check() {
    await this.db.$queryRaw`SELECT 1`;
    return { status: 'ok', database: 'up' };
  }
}
