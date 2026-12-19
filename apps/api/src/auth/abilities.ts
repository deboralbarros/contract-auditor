import { AbilityBuilder, createMongoAbility, MongoAbility } from '@casl/ability';
import { Injectable } from '@nestjs/common';
import { AuthUser } from './auth.types';

export type Action = 'read' | 'reject' | 'approve' | 'approveDraft' | 'ask';
export type SubjectName = 'Exception' | 'Contract';
export type AppAbility = MongoAbility<[Action, SubjectName | { __caslSubjectType__: SubjectName; regional: string }]>;

/**
 * RBAC (what the role may do) + ABAC (regional condition on the subject). Deny by default: an unknown role gets no
 * rules. The conditions are a second line of defence; the primary scope is `tenantWhere` in the queries.
 */
@Injectable()
export class AbilityFactory {
  build(user: AuthUser): AppAbility {
    const { can, build } = new AbilityBuilder<AppAbility>(createMongoAbility);
    const own = user.role === 'CORPORATE_AUDITOR' ? {} : { regional: user.regional ?? '__NO_REGIONAL__' };

    switch (user.role) {
      case 'REGIONAL_AUDITOR':
        can(['read', 'reject'], 'Exception', own);
        can(['read', 'ask'], 'Contract', own);
        break;
      case 'REGIONAL_MANAGER':
        can(['read', 'reject', 'approve', 'approveDraft'], 'Exception', own);
        can(['read', 'ask'], 'Contract', own);
        break;
      case 'CORPORATE_AUDITOR': // reads and asks everywhere, never decides
        can('read', 'Exception');
        can(['read', 'ask'], 'Contract');
        break;
      default:
        break; // unknown role: no permissions
    }
    return build({ detectSubjectType: (s) => (typeof s === 'string' ? s : s.__caslSubjectType__) });
  }
}
