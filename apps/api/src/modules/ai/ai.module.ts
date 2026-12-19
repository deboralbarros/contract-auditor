import { Global, Logger, Module } from '@nestjs/common';
import { AiGateway } from './ai.gateway';
import { AI_CONFIG, aiRuntimeConfig, AiRuntimeConfig } from './ai.config';
import { AI_PROVIDER } from './ai.provider';
import { GeminiAiProvider } from './gemini-ai.provider';
import { MockAiProvider } from './mock-ai.provider';

/** `GEMINI_MODE=mock|real` picks the adapter. A `real` mode without a key still boots: every call falls back. */
@Global()
@Module({
  providers: [
    { provide: AI_CONFIG, useFactory: aiRuntimeConfig },
    {
      provide: AI_PROVIDER,
      inject: [AI_CONFIG],
      useFactory: (c: AiRuntimeConfig) => {
        if (c.mode === 'real') {
          if (!c.apiKey) new Logger('AiModule').warn('GEMINI_MODE=real but GEMINI_API_KEY is empty: AI calls will fail and the deterministic fallback will be used');
          return new GeminiAiProvider({ apiKey: c.apiKey, model: c.model });
        }
        return new MockAiProvider({ latencyMs: c.mockLatencyMs, failure: c.mockFailure });
      },
    },
    AiGateway,
  ],
  exports: [AI_CONFIG, AI_PROVIDER, AiGateway],
})
export class AiModule {}
