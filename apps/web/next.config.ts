import type { NextConfig } from 'next';
import { resolve } from 'node:path';

const config: NextConfig = {
  // The UI talks to the API only through the Next BFF proxy (app/api/bff); nothing here exposes the API origin.
  poweredByHeader: false,
  // Self-contained server for the Docker image (traces dependencies from the monorepo root).
  output: 'standalone',
  outputFileTracingRoot: resolve(__dirname, '../..'),
};
export default config;
