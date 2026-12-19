import { RejectionReason } from '../../generated/audit/client';
import { DecisionValidationError } from './decision.errors';

export interface DecisionInput {
  outcome: 'APPROVED' | 'REJECTED';
  reasonCode?: RejectionReason;
  comment?: string;
  /** Rule the auditor considers wrong (structured feedback for tuning). Rejections only. */
  contestedRule?: string;
}

/** Structured-rejection contract: a rejection needs a reason; "OTHER" needs a written comment. */
export function validateDecision(input: DecisionInput): void {
  if (input.outcome === 'APPROVED') {
    if (input.reasonCode || input.contestedRule) throw new DecisionValidationError('Approvals must not carry a rejection reason or contested rule');
    return;
  }
  if (!input.reasonCode) throw new DecisionValidationError('A rejection requires a reasonCode');
  if (input.reasonCode === 'OTHER' && !(input.comment && input.comment.trim().length >= 10))
    throw new DecisionValidationError('reasonCode OTHER requires a comment of at least 10 characters');
}
