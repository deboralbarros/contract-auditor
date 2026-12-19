import { PrismaClient, Role } from '../generated/audit/client';
import { hashPassword } from '../auth/password';

export const DEV_PASSWORD = 'senha123';

export const SEED_USERS: { email: string; name: string; role: Role; regional: string | null }[] = [
  { email: 'auditor.sul@auditor.local', name: 'Auditora Sul', role: 'REGIONAL_AUDITOR', regional: 'SUL' },
  { email: 'gestor.sul@auditor.local', name: 'Gestor Sul', role: 'REGIONAL_MANAGER', regional: 'SUL' },
  { email: 'auditor.sudeste@auditor.local', name: 'Auditor Sudeste', role: 'REGIONAL_AUDITOR', regional: 'SUDESTE' },
  { email: 'gestor.sudeste@auditor.local', name: 'Gestora Sudeste', role: 'REGIONAL_MANAGER', regional: 'SUDESTE' },
  { email: 'auditor.nordeste@auditor.local', name: 'Auditor Nordeste', role: 'REGIONAL_AUDITOR', regional: 'NORDESTE' },
  { email: 'gestor.nordeste@auditor.local', name: 'Gestor Nordeste', role: 'REGIONAL_MANAGER', regional: 'NORDESTE' },
  { email: 'corporativo@auditor.local', name: 'Auditoria Corporativa', role: 'CORPORATE_AUDITOR', regional: null },
];

/** Dev/demo users. Idempotent: existing users keep their id and password hash. */
export async function seedUsers(audit: PrismaClient): Promise<void> {
  for (const u of SEED_USERS) {
    await audit.user.upsert({ where: { email: u.email }, create: { ...u, passwordHash: hashPassword(DEV_PASSWORD) }, update: { name: u.name, role: u.role, regional: u.regional } });
  }
}
