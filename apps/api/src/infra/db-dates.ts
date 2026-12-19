import { IsoDate } from '../core/types';

/** ISO date -> `Date` at midnight UTC, which is what Prisma expects for `@db.Date`. */
export const isoToDb = (iso: IsoDate): Date => new Date(`${iso}T00:00:00.000Z`);
export const isoToDbOrNull = (iso: IsoDate | null): Date | null => (iso ? isoToDb(iso) : null);
