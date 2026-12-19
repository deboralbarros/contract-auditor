import { Inject, Injectable } from '@nestjs/common';
import { AuditDb } from '../../infra/audit-db';
import { Prisma, PrismaClient } from '../../generated/audit/client';
import { DecisionConflictError, ExceptionNotFoundError } from './decision.errors';
import { DecisionInput, validateDecision } from './decision.rules';

export interface Actor {
  id: string;
  /** Tenant scope. `null` = corporate (all regionals). */
  regional: string | null;
}

/**
 * Human decision on an exception. Concurrency is handled in two independent layers:
 *  1. optimistic lock: compare-and-swap on (status = OPEN, version) in a single UPDATE;
 *  2. UNIQUE(Decision.exceptionId): even if the application logic were bypassed, the database refuses a 2nd decision.
 * Both writes and the audit log are one transaction: a failure leaves the exception untouched.
 */
@Injectable()
export class DecisionService {
  constructor(@Inject(AuditDb) private readonly audit: PrismaClient) {}

  async decide(exceptionId: string, input: DecisionInput, actor: Actor, expectedVersion?: number) {
    validateDecision(input);

    try {
      return await this.audit.$transaction(async (tx) => {
        // Tenant isolation is part of the query, not a post-filter.
        const current = await tx.auditException.findFirst({ where: { id: exceptionId, ...(actor.regional ? { regional: actor.regional } : {}) } });
        if (!current) throw new ExceptionNotFoundError(exceptionId);

        const swapped = await tx.auditException.updateMany({
          where: { id: exceptionId, status: 'OPEN', version: expectedVersion ?? current.version },
          data: { status: input.outcome, version: { increment: 1 } },
        });
        if (swapped.count === 0) {
          const now = await tx.auditException.findUniqueOrThrow({ where: { id: exceptionId } });
          if (now.status !== 'OPEN') throw new DecisionConflictError('ALREADY_DECIDED', `Exception already ${now.status}`);
          throw new DecisionConflictError('STALE_VERSION', `Expected version ${expectedVersion}, current is ${now.version}`);
        }

        const decision = await tx.decision.create({
          data: {
            exceptionId,
            outcome: input.outcome,
            reasonCode: input.reasonCode ?? null,
            comment: input.comment?.trim() || null,
            contestedRule: input.contestedRule ?? null,
            decidedById: actor.id,
          },
        });
        await tx.auditLog.create({
          data: { actorId: actor.id, action: `DECISION_${input.outcome}`, entity: 'AuditException', entityId: exceptionId, details: { decisionId: decision.id, reasonCode: input.reasonCode ?? null } },
        });
        return { decision, version: current.version + 1 };
      });
    } catch (err) {
      // Backstop: the unique constraint fired (e.g. a decision row exists although the exception looked open).
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')
        throw new DecisionConflictError('ALREADY_DECIDED', 'A decision already exists for this exception');
      throw err;
    }
  }
}
