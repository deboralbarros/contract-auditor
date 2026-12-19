import { appConfig } from '../../infra/config';

export const AI_CONFIG = Symbol('AI_CONFIG');

export interface AiRuntimeConfig {
  mode: 'mock' | 'real';
  apiKey: string | undefined;
  model: string;
  /** Mock only: total simulated latency of a draft, spread across its chunks. */
  mockLatencyMs: number;
  /** Mock only: inject a failure to exercise the fallback. */
  mockFailure: 'none' | 'error' | 'timeout' | 'midstream';
  firstChunkTimeoutMs: number;
  totalTimeoutMs: number;
  maxAttempts: number;
  backoffMs: number;
  breakerThreshold: number;
  breakerCooldownMs: number;
}

export const aiRuntimeConfig = (): AiRuntimeConfig => {
  const c = appConfig();
  return {
    mode: c.geminiMode,
    apiKey: c.geminiApiKey,
    model: c.geminiModel,
    mockLatencyMs: c.mockLatencyMs,
    mockFailure: c.mockFailure,
    firstChunkTimeoutMs: c.aiFirstChunkTimeoutMs,
    totalTimeoutMs: c.aiTotalTimeoutMs,
    maxAttempts: c.aiMaxAttempts,
    backoffMs: c.aiBackoffMs,
    breakerThreshold: 3,
    breakerCooldownMs: 30_000,
  };
};
