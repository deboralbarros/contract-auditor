/** Domain errors; controllers map them to HTTP (404, 409, 422). Kept free of Nest imports. */
export class ExceptionNotFoundError extends Error {
  constructor(readonly exceptionId: string) {
    super(`Exception ${exceptionId} not found`);
  }
}

export class DecisionConflictError extends Error {
  constructor(
    readonly reason: 'ALREADY_DECIDED' | 'STALE_VERSION',
    message: string,
  ) {
    super(message);
  }
}

export class DecisionValidationError extends Error {}
