import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Response } from 'express';
import { DecisionConflictError, DecisionValidationError, ExceptionNotFoundError } from '../modules/decisions/decision.errors';
import { clientMessage, ERR } from './error-messages';

/**
 * The one place an error becomes an HTTP response. Domain errors (which carry no HTTP knowledge) map to 404/409/422;
 * framework errors keep their status and body but get a pt-BR `message`; anything unexpected is a generic 500 that
 * never leaks internals (the details go to the log).
 */
@Catch()
export class DomainExceptionFilter implements ExceptionFilter {
  private readonly log = new Logger(DomainExceptionFilter.name);

  catch(err: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    if (err instanceof ExceptionNotFoundError)
      return res.status(HttpStatus.NOT_FOUND).json({ statusCode: 404, error: 'Not Found', message: ERR.exceptionNotFound });
    if (err instanceof DecisionConflictError)
      return res.status(HttpStatus.CONFLICT).json({ statusCode: 409, error: 'Conflict', code: err.reason, message: err.reason === 'ALREADY_DECIDED' ? ERR.alreadyDecided : ERR.staleVersion });
    if (err instanceof DecisionValidationError)
      return res.status(HttpStatus.UNPROCESSABLE_ENTITY).json({ statusCode: 422, error: 'Unprocessable Entity', message: err.message });
    if (err instanceof HttpException) {
      const status = err.getStatus();
      const body = err.getResponse();
      const obj = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
      return res.status(status).json({ ...obj, statusCode: status, message: clientMessage(status, obj.message ?? body) });
    }
    this.log.error(err instanceof Error ? (err.stack ?? err.message) : String(err));
    return res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({ statusCode: 500, error: 'Internal Server Error', message: ERR.internal });
  }
}
