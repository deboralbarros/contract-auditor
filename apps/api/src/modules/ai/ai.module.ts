import { Global, Module } from '@nestjs/common';
import { AI_PROVIDER } from './ai.provider';
import { MockAiProvider } from './mock-ai.provider';

/** Step 5 wires the mock only; the real Gemini adapter and `GEMINI_MODE` switch arrive with the AI pipeline. */
@Global()
@Module({ providers: [{ provide: AI_PROVIDER, useClass: MockAiProvider }], exports: [AI_PROVIDER] })
export class AiModule {}
