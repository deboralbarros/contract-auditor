import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Local runs: load the repository-root .env. In Docker/CI the environment is injected, so a missing file is fine.
 * Variables already set are never overridden. Hand-rolled because `process.loadEnvFile` is not available inside
 * Jest's sandboxed `process`, and a dotenv dependency is not worth it for KEY=VALUE lines.
 */
function loadEnv(file: string): void {
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    return;
  }
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m || line.trim().startsWith('#')) continue;
    const value = m[2].replace(/^(['"])(.*)\1$/, '$2');
    if (process.env[m[1]] === undefined) process.env[m[1]] = value;
  }
}

loadEnv(resolve(__dirname, '../../../../.env'));
