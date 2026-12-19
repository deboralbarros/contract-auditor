import { AiError, AiNotConfiguredError } from './ai.errors';
import { AiGenerateOptions, AiProvider, AiRequest } from './ai.provider';
import { buildPrompt } from './prompts';

export interface GeminiOptions {
  apiKey: string | undefined;
  model: string;
  baseUrl?: string;
  /** Injectable for tests. Defaults to the global `fetch`. */
  fetchImpl?: typeof fetch;
}

/**
 * Real adapter over the Gemini REST streaming endpoint (`streamGenerateContent?alt=sse`). Plain `fetch`, so there is
 * no SDK dependency. The key travels in a header (never in the URL) and is never part of an error message or log.
 */
export class GeminiAiProvider implements AiProvider {
  readonly mode = 'real' as const;
  readonly model: string;

  constructor(private readonly options: GeminiOptions) {
    this.model = options.model;
  }

  async *generate(request: AiRequest, { signal }: AiGenerateOptions = {}): AsyncIterable<string> {
    const key = this.options.apiKey;
    if (!key) throw new AiNotConfiguredError();

    const prompt = buildPrompt(request);
    const doFetch = this.options.fetchImpl ?? fetch;
    const url = `${this.options.baseUrl ?? 'https://generativelanguage.googleapis.com/v1beta'}/models/${encodeURIComponent(this.model)}:streamGenerateContent?alt=sse`;

    let res: Response;
    try {
      res = await doFetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: prompt.system }] },
          contents: [{ role: 'user', parts: [{ text: prompt.user }] }],
          generationConfig: { temperature: 0.2, maxOutputTokens: 1500 },
        }),
        signal,
      });
    } catch (err) {
      if (signal?.aborted) throw err;
      throw new AiError('Gemini network error'); // deliberately drops the original message: it could echo the URL
    }
    if (!res.ok) throw new AiError(`Gemini HTTP ${res.status}`, { retriable: res.status === 429 || res.status >= 500 });
    if (!res.body) throw new AiError('Gemini returned no body');

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let produced = false;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (!line.startsWith('data:')) continue;
          const text = this.extractText(line.slice(5).trim());
          if (text) {
            produced = true;
            yield text;
          }
        }
      }
    } finally {
      void reader.cancel().catch(() => undefined);
    }
    if (!produced) throw new AiError('Gemini returned an empty answer');
  }

  private extractText(json: string): string {
    let payload: { candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[]; promptFeedback?: { blockReason?: string } };
    try {
      payload = JSON.parse(json);
    } catch {
      throw new AiError('Gemini sent a malformed event');
    }
    if (payload.promptFeedback?.blockReason) throw new AiError('Gemini blocked the prompt', { retriable: false });
    const candidate = payload.candidates?.[0];
    if (candidate?.finishReason === 'SAFETY') throw new AiError('Gemini blocked the answer', { retriable: false });
    return (candidate?.content?.parts ?? []).map((p) => p.text ?? '').join('');
  }
}
