import './env';
import { defineConfig } from 'prisma/config';

// Own model (schema "audit"): migrated with SQL files in prisma/audit/migrations.
// `?schema=audit` keeps Prisma's _prisma_migrations table inside "audit" (the app role cannot write to "public").
const base = process.env.AUDIT_DATABASE_URL ?? '';
export default defineConfig({
  schema: 'audit/schema.prisma',
  migrations: { path: 'audit/migrations' },
  datasource: { url: base.includes('?') ? base : `${base}?schema=audit` },
});
