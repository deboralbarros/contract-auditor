import './load-env';

/** Central place for environment access, with safe defaults for local development only. */
export const appConfig = () => ({
  port: Number(process.env.API_PORT ?? 3001),
  jwtSecret: process.env.JWT_SECRET ?? 'dev-only-secret-change-me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '8h',
  /** Injected clock for audits: reproducible, never implicit. */
  today: (): string => process.env.AUDIT_TODAY ?? new Date().toISOString().slice(0, 10),
});
