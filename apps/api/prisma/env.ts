// Loads the root .env for Prisma CLI configs (Node >= 20.12). Missing file is fine (CI/Docker inject env).
try {
  process.loadEnvFile(new URL('../../../.env', import.meta.url));
} catch {
  /* env provided by the environment */
}
