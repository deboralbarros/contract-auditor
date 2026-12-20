import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createSourceClient } from '../../infra/source-client';
import { DOCUMENT_TYPES } from './document-types';

/** The web app cannot be imported from the API build, so its label map is read from the source file. */
function webLabels(): Record<string, string> {
  const src = readFileSync(join(__dirname, '../../../../web/lib/format.ts'), 'utf8');
  const body = /export const DOCUMENT_TYPE[^=]*=\s*\{([^}]*)\}/.exec(src)?.[1] ?? '';
  return Object.fromEntries([...body.matchAll(/(\w+):\s*'([^']*)'/g)].map((m) => [m[1], m[2]]));
}

describe('document type labels', () => {
  const labels = webLabels();
  it.each([...DOCUMENT_TYPES])('the web app has a pt-BR label for %s', (type) => {
    expect(labels[type]).toBeTruthy();
    expect(labels[type]).not.toMatch(/^[A-Z_]+$/);
    expect(labels[type]).not.toContain('_');
  });
  it('has no label for a type the GED never holds', () => expect(Object.keys(labels).sort()).toEqual([...DOCUMENT_TYPES].sort()));

  it('every type present in the seed GED is in the list', async () => {
    const prisma = createSourceClient('postgresql://app:app@localhost:5440/auditor');
    try {
      const rows = await prisma.tb_anexos_ged.findMany({ distinct: ['tp_documento'], select: { tp_documento: true } });
      expect(rows.length).toBeGreaterThan(0);
      for (const r of rows) expect(DOCUMENT_TYPES as readonly string[]).toContain(r.tp_documento);
    } finally {
      await prisma.$disconnect();
    }
  });
});
