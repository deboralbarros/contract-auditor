import './env';
import { defineConfig } from 'prisma/config';

// Source systems (schema "src"): introspected with `prisma db pull`, never migrated.
export default defineConfig({
  schema: 'source/schema.prisma',
  datasource: { url: process.env.SOURCE_DATABASE_URL ?? '' },
});
