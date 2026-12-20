import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Component tests only (e2e/ belongs to Playwright).
export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('.', import.meta.url)) } },
  test: { environment: 'jsdom', include: ['components/**/*.test.tsx', 'lib/**/*.test.ts'], setupFiles: ['./vitest.setup.ts'], restoreMocks: true },
});
