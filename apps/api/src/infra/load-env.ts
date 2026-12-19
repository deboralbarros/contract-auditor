import { resolve } from 'node:path';

// Local runs: load the repository-root .env (Node >= 20.12). In Docker/CI the environment is injected, so a
// missing file is fine. Variables already set are never overridden.
try {
  process.loadEnvFile(resolve(__dirname, '../../../../.env'));
} catch {
  /* no .env file */
}
