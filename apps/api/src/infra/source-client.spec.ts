import { createSourceClient } from './source-client';

describe('source client (integration, needs docker compose db)', () => {
  const prisma = createSourceClient('postgresql://app:app@localhost:5440/auditor');
  afterAll(() => prisma.$disconnect());

  it('reads typed rows from src', async () => {
    const c = await prisma.tb_contratos_mestre.findUniqueOrThrow({ where: { cd_contrato: 'CT-2024-0101' } });
    expect(c.vl_teto_inicial.toString()).toBe('1200000');
    expect(typeof c.dt_inicio_orig).toBe('string');
  });
});
