import { Role } from '../generated/audit/client';

/** What the JWT carries and what controllers receive. */
export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  /** null for corporate users. */
  regional: string | null;
}
