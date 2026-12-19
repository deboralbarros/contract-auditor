import { RetrievedClause } from '../../core/parsing/retrieval';

/** Everything the model may use to answer. Deterministic data only; the model never calculates. */
export interface AskFacts {
  contract: { code: string; category: string; regional: string };
  /** Pre-computed, deterministic summary lines (term, ceiling, suspensions, cut-off...). */
  summary: string[];
  clauses: RetrievedClause[];
  openExceptions: { title: string; summary: string }[];
}

export interface AskRequest {
  task: 'ASK';
  question: string;
  facts: AskFacts;
}

export interface AiGenerateOptions {
  signal?: AbortSignal;
}

/** Port for the language model. `GEMINI_MODE=mock|real` selects the adapter (see ai.module). */
export interface AiProvider {
  readonly mode: 'mock' | 'real';
  readonly model: string;
  /** Streams text chunks. Rejects on failure; callers own the fallback. */
  generate(request: AskRequest, options?: AiGenerateOptions): AsyncIterable<string>;
}

export const AI_PROVIDER = Symbol('AI_PROVIDER');
