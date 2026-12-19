import { Inject, Injectable, Logger } from '@nestjs/common';
import { AiError, AiTimeoutError, AiUnavailableError } from './ai.errors';
import { AI_PROVIDER, AiProvider, AiRequest } from './ai.provider';
import { AiRuntimeConfig, AI_CONFIG } from './ai.config';
import { CircuitBreaker } from './circuit-breaker';

export type GatewayEvent = { type: 'chunk'; text: string } | { type: 'reset' };

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * The only door to the AI. Adds, around any provider: per-attempt timeouts (first chunk and total), bounded retries
 * with exponential backoff, a circuit breaker and structured logs. When it gives up it throws `AiUnavailableError`;
 * callers decide the fallback. It never logs prompts or keys.
 */
@Injectable()
export class AiGateway {
  private readonly log = new Logger(AiGateway.name);
  private readonly breaker: CircuitBreaker;

  constructor(
    @Inject(AI_PROVIDER) readonly provider: AiProvider,
    @Inject(AI_CONFIG) private readonly config: AiRuntimeConfig,
  ) {
    this.breaker = new CircuitBreaker({ failureThreshold: config.breakerThreshold, cooldownMs: config.breakerCooldownMs });
  }

  get circuit(): string {
    return this.breaker.state;
  }

  /**
   * Streams chunks. If an attempt fails after chunks were already emitted, a `reset` event tells the consumer to
   * discard what it has before the next attempt streams from the start.
   */
  async *stream(request: AiRequest, outerSignal?: AbortSignal): AsyncGenerator<GatewayEvent> {
    if (!this.breaker.tryAcquire()) {
      this.log.warn(JSON.stringify({ event: 'ai_call', task: request.task, ok: false, error: 'CIRCUIT_OPEN' }));
      throw new AiUnavailableError('AI circuit is open');
    }

    let lastError: unknown;
    for (let attempt = 1; attempt <= this.config.maxAttempts; attempt++) {
      const started = Date.now();
      let emitted = 0;
      try {
        for await (const text of this.attempt(request, outerSignal)) {
          emitted++;
          yield { type: 'chunk', text };
        }
        this.breaker.recordSuccess();
        this.log.log(JSON.stringify({ event: 'ai_call', task: request.task, mode: this.provider.mode, model: this.provider.model, attempt, ok: true, ms: Date.now() - started }));
        return;
      } catch (err) {
        lastError = err;
        if (outerSignal?.aborted) throw err; // the caller left; not a provider failure
        const retriable = err instanceof AiError ? err.retriable : true;
        this.log.warn(JSON.stringify({ event: 'ai_call', task: request.task, mode: this.provider.mode, model: this.provider.model, attempt, ok: false, ms: Date.now() - started, error: err instanceof Error ? err.constructor.name : 'unknown', reason: err instanceof AiError ? err.message : undefined, retriable }));
        if (emitted > 0) yield { type: 'reset' };
        if (!retriable || attempt === this.config.maxAttempts) break;
        await sleep(this.config.backoffMs * 2 ** (attempt - 1));
      }
    }
    this.breaker.recordFailure();
    throw new AiUnavailableError('AI unavailable after retries', lastError);
  }

  /** Collects the whole answer (used by Q&A, where a partial answer is useless). */
  async complete(request: AiRequest, signal?: AbortSignal): Promise<string> {
    let text = '';
    for await (const ev of this.stream(request, signal)) text = ev.type === 'reset' ? '' : text + ev.text;
    return text;
  }

  /** One attempt with a first-chunk timeout and a total timeout. Aborts the provider call on timeout. */
  private async *attempt(request: AiRequest, outerSignal?: AbortSignal): AsyncGenerator<string> {
    const ac = new AbortController();
    const onOuterAbort = () => ac.abort();
    outerSignal?.addEventListener('abort', onOuterAbort, { once: true });
    const deadline = Date.now() + this.config.totalTimeoutMs;
    const iterator = this.provider.generate(request, { signal: ac.signal })[Symbol.asyncIterator]();
    let first = true;
    try {
      for (;;) {
        const limit = Math.min(first ? this.config.firstChunkTimeoutMs : this.config.totalTimeoutMs, deadline - Date.now());
        if (limit <= 0) throw new AiTimeoutError('the complete answer');
        let timer: NodeJS.Timeout | undefined;
        const timeout = new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new AiTimeoutError(first ? 'the first chunk' : 'the next chunk')), limit);
        });
        let step: IteratorResult<string>;
        try {
          step = await Promise.race([iterator.next(), timeout]);
        } finally {
          clearTimeout(timer);
        }
        if (step.done) return;
        first = false;
        yield step.value;
      }
    } finally {
      ac.abort(); // releases the provider (HTTP request, timers) on success, failure, timeout or caller abort
      outerSignal?.removeEventListener('abort', onOuterAbort);
      void iterator.return?.().catch(() => undefined);
    }
  }
}
