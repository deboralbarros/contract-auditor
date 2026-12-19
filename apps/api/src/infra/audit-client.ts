import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/audit/client';

/** Client for the own model (schema "audit"). */
export function createAuditClient(connectionString = process.env.AUDIT_DATABASE_URL): PrismaClient {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }, { schema: 'audit' }) });
}
