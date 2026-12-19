import './load-env';

const oneOf = <T extends string>(name: string, value: string | undefined, allowed: readonly T[], fallback: T): T => {
  if (value === undefined || value === '') return fallback;
  if (!allowed.includes(value as T)) throw new Error(`Invalid ${name}="${value}". Allowed: ${allowed.join(', ')}`);
  return value as T;
};
const int = (value: string | undefined, fallback: number): number => (value === undefined || value === '' ? fallback : Number(value));

/** In production the secret must be provided: a well-known default would make every token forgeable. */
const jwtSecret = (): string => {
  const secret = process.env.JWT_SECRET;
  if (process.env.NODE_ENV === 'production' && (!secret || secret.startsWith('change-me'))) throw new Error('JWT_SECRET must be set to a real secret in production');
  return secret || 'dev-only-secret-change-me';
};

/** Central place for environment access, with safe defaults for local development only. */
export const appConfig = () => ({
  port: Number(process.env.API_PORT ?? 3001),
  jwtSecret: jwtSecret(),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '8h',
  /** Injected clock for audits: reproducible, never implicit. */
  /** `mock` (default, no network) or `real` (Gemini). Invalid values fail at startup. */
  geminiMode: oneOf('GEMINI_MODE', process.env.GEMINI_MODE, ['mock', 'real'] as const, 'mock'),
  /** Secret. Only ever read from the environment; never logged, never committed. */
  geminiApiKey: process.env.GEMINI_API_KEY || undefined,
  geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  mockLatencyMs: int(process.env.GEMINI_MOCK_LATENCY_MS, 5500),
  mockFailure: oneOf('GEMINI_MOCK_FAILURE', process.env.GEMINI_MOCK_FAILURE, ['none', 'error', 'timeout', 'midstream'] as const, 'none'),
  aiFirstChunkTimeoutMs: int(process.env.AI_FIRST_CHUNK_TIMEOUT_MS, 8000),
  aiTotalTimeoutMs: int(process.env.AI_TOTAL_TIMEOUT_MS, 20000),
  aiMaxAttempts: int(process.env.AI_MAX_ATTEMPTS, 2),
  aiBackoffMs: int(process.env.AI_BACKOFF_MS, 400),
  today: (): string => process.env.AUDIT_TODAY || new Date().toISOString().slice(0, 10),
});
