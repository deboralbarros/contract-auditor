import { Prisma } from '../generated/audit/client';

/** Decimal(18,0) cents -> number. Safe up to 2^53 cents (~R$ 90 trillion). */
export const centsOf = (d: Prisma.Decimal | null | undefined): number => (d == null ? 0 : d.toNumber());
