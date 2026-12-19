import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/source/client';

/** Typed, read-only client over the source systems (schema "src"). */
export function createSourceClient(connectionString = process.env.SOURCE_DATABASE_URL): PrismaClient {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}
