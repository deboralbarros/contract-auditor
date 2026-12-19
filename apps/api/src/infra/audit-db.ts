import { Global, Injectable, Module, OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/audit/client';
import './load-env';

/** Nest-managed audit client (own model). Connection is closed on shutdown. */
@Injectable()
export class AuditDb extends PrismaClient implements OnModuleDestroy {
  constructor() {
    super({ adapter: new PrismaPg({ connectionString: process.env.AUDIT_DATABASE_URL }, { schema: 'audit' }) });
  }
  async onModuleDestroy() {
    await this.$disconnect();
  }
}

@Global()
@Module({ providers: [AuditDb], exports: [AuditDb] })
export class DatabaseModule {}
