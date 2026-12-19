import { AuthUser } from './auth.types';

/** Sentinel no real regional can have: a regional user without a regional sees NOTHING (fail closed). */
export const NO_REGIONAL = '__NO_REGIONAL__';

/**
 * Tenant scope as a Prisma `where` fragment. Every query that touches tenant data MUST spread this into its
 * `where`, so isolation is enforced by the database and not by filtering rows afterwards.
 */
export function tenantWhere(user: AuthUser): { regional?: string } {
  if (user.role === 'CORPORATE_AUDITOR') return {};
  return { regional: user.regional ?? NO_REGIONAL };
}

/** Same scope for `Contract` queries (the column is also called `regional`). */
export const contractTenantWhere = tenantWhere;

/** `null` = every regional (corporate); otherwise the single allowed regional. */
export function actorRegional(user: AuthUser): string | null {
  return user.role === 'CORPORATE_AUDITOR' ? null : (user.regional ?? NO_REGIONAL);
}
