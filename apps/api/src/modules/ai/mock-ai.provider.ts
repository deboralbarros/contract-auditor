import { renderNotificationDraft } from '../../core/notification/draft-template';
import { AiError } from './ai.errors';
import { AiGenerateOptions, AiProvider, AiRequest } from './ai.provider';

export interface MockOptions {
  /** Total simulated latency for a draft, spread over its chunks (the brief asks for 5–6s). */
  latencyMs: number;
  failure: 'none' | 'error' | 'timeout' | 'midstream';
}

const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(new AiError('aborted'));
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => (clearTimeout(t), reject(new AiError('aborted'))), { once: true });
  });

/** Deterministic stand-in for Gemini: no network, same facts give the same text; can simulate latency and failures. */
export class MockAiProvider implements AiProvider {
  readonly mode = 'mock' as const;
  readonly model = 'mock-deterministic';

  constructor(private readonly options: MockOptions = { latencyMs: 0, failure: 'none' }) {}

  async *generate(request: AiRequest, { signal }: AiGenerateOptions = {}): AsyncIterable<string> {
    const { failure, latencyMs } = this.options;
    if (failure === 'error') throw new AiError('Mock provider failure');
    if (failure === 'timeout') await wait(60 * 60 * 1000, signal); // never answers in time; the gateway aborts it

    const pieces = request.task === 'ASK' ? this.answer(request) : this.draft(request);
    const pause = pieces.length > 1 ? latencyMs / pieces.length : 0;
    let i = 0;
    for (const piece of pieces) {
      if (pause) await wait(pause, signal);
      if (failure === 'midstream' && i === Math.floor(pieces.length / 2)) throw new AiError('Mock provider failure mid-stream');
      yield piece;
      i++;
    }
  }

  private draft(request: Extract<AiRequest, { task: 'DRAFT' }>): string[] {
    // Streams the deterministic text word by word, as a model would.
    return renderNotificationDraft(request.facts, { withoutAi: false }).split(/(?<=\s)/);
  }

  private answer(request: Extract<AiRequest, { task: 'ASK' }>): string[] {
    const { question, facts } = request;
    if (!facts.clauses.length) return [`Não encontrei nos documentos do contrato ${facts.contract.code} um trecho que responda a "${question}". Consulte o jurídico.`];
    const top = facts.clauses[0];
    const out = [`Com base no contrato ${facts.contract.code}, a ${top.ref}${top.title ? ` (${top.title})` : ''} do documento ${top.fileName} dispõe: «${top.text}»`];
    if (facts.clauses.length > 1) out.push(` Também é relevante: ${facts.clauses.slice(1).map((c) => `${c.ref} de ${c.fileName}`).join('; ')}.`);
    return out;
  }
}
