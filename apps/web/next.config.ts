import type { NextConfig } from 'next';

const config: NextConfig = {
  // The UI talks to the API only through the Next BFF proxy (app/api/bff); nothing here exposes the API origin.
  poweredByHeader: false,
};
export default config;
