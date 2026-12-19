import { ArgumentsHost, Catch, ExceptionFilter, HttpStatus } from '@nestjs/common';
import type { Response } from 'express';
import { DecisionConflictError, DecisionValidationError, ExceptionNotFoundError } from '../modules/decisions/decision.errors';

/** Maps domain errors (which carry no HTTP knowledge) to the API's error shape. */
@Catch(ExceptionNotFoundError, DecisionConflictError, DecisionValidationError)
export class DomainExceptionFilter implements ExceptionFilter {
  catch(err: ExceptionNotFoundError | DecisionConflictError | DecisionValidationError, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    if (err instanceof ExceptionNotFoundError)
      return res.status(HttpStatus.NOT_FOUND).json({ statusCode: 404, error: 'Not Found', message: 'Exceção não encontrada' });
    if (err instanceof DecisionConflictError)
      return res.status(HttpStatus.CONFLICT).json({ statusCode: 409, error: 'Conflict', code: err.reason, message: err.reason === 'ALREADY_DECIDED' ? 'Esta exceção já foi decidida' : 'A exceção mudou desde que você a abriu; recarregue e tente de novo' });
    return res.status(HttpStatus.UNPROCESSABLE_ENTITY).json({ statusCode: 422, error: 'Unprocessable Entity', message: err.message });
  }
}
