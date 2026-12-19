/** Failure of the AI integration. None of these may ever propagate to a financial-data route. */
export class AiError extends Error {
  /** Whether trying again can help (timeouts, 429, 5xx) or not (not configured, blocked, invalid output). */
  readonly retriable: boolean;
  constructor(message: string, options: { retriable?: boolean } = {}) {
    super(message);
    this.retriable = options.retriable ?? true;
  }
}
export class AiNotConfiguredError extends AiError {
  constructor() {
    super('AI provider is not configured (GEMINI_API_KEY missing)', { retriable: false });
  }
}
export class AiTimeoutError extends AiError {
  constructor(what: string) {
    super(`AI timed out waiting for ${what}`);
  }
}
export class AiInvalidOutputError extends AiError {
  constructor(message: string) {
    super(message, { retriable: false });
  }
}
/** Raised by the gateway after retries are exhausted or while the circuit is open. */
export class AiUnavailableError extends AiError {
  constructor(
    message: string,
    readonly cause?: unknown,
  ) {
    super(message, { retriable: false });
  }
}
