import { defineConfig } from '@playwright/test';
import { resolve } from 'node:path';

const API_PORT = 3101;
const WEB_PORT = 3211;
const dbUrl = `postgresql://app:app@localhost:${process.env.DB_PORT ?? 5440}/auditor_e2e`;
const apiDir = resolve(__dirname, '../api');

/**
 * Needs: docker compose db running, and `npm run build` done for both apps (the root script `test:e2e` does it).
 * Uses the installed Google Chrome so no browser download is required; on CI, run `npx playwright install chromium`
 * and change `channel` to undefined.
 */
export default defineConfig({
  testDir: './e2e',
  workers: 1,
  fullyParallel: false,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  globalTeardown: './e2e/global-teardown.ts',
  use: { baseURL: `http://localhost:${WEB_PORT}`, channel: process.env.PW_CHANNEL ?? 'chrome', trace: 'retain-on-failure' },
  webServer: [
    {
      command: `node ${resolve(__dirname, 'e2e/db.cjs')} create && node dist/main.js`,
      cwd: apiDir,
      url: `http://localhost:${API_PORT}/health`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        API_PORT: String(API_PORT),
        SOURCE_DATABASE_URL: dbUrl,
        AUDIT_DATABASE_URL: dbUrl,
        JWT_SECRET: 'e2e-secret-not-for-production',
        // Hermetic: never the real provider, whatever the developer has in .env.
        GEMINI_MODE: 'mock',
        GEMINI_API_KEY: '',
        GEMINI_MOCK_FAILURE: 'none',
        GEMINI_MOCK_LATENCY_MS: '300',
        AUDIT_TODAY: '2026-12-19',
      },
    },
    {
      command: `npx next start -p ${WEB_PORT}`,
      cwd: __dirname,
      url: `http://localhost:${WEB_PORT}/login`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { API_URL: `http://localhost:${API_PORT}` },
    },
  ],
});
