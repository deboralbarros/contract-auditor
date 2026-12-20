import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ContractSummary } from './ContractSummary';

// CT-2024-0106 (seed): initial R$ 300.000,00 + addendum R$ 50.000,00 = effective R$ 350.000,00
const c0106 = { category: 'TI_SERVICOS', regional: 'NORDESTE', startDate: '2024-04-01', effectiveEnd: '2027-03-31', ceilingCents: 35_000_000, addendaCents: 5_000_000 };

describe('ContractSummary', () => {
  it('shows the REAL initial ceiling, the addenda and the ceiling in force (regression: it showed the effective one as "inicial")', () => {
    const { container } = render(<ContractSummary contract={c0106} ceilingInForceCents={35_000_000} />);
    expect(container).toHaveTextContent('teto inicial R$ 300.000,00 · aditivos R$ 50.000,00 · teto vigente R$ 350.000,00');
    expect(container).toHaveTextContent('TI / Serviços · NORDESTE');
  });

  it('a competence before the addendum took effect shows the smaller ceiling in force, with the same initial one', () => {
    const { container } = render(<ContractSummary contract={c0106} ceilingInForceCents={30_000_000} />);
    expect(container).toHaveTextContent('teto inicial R$ 300.000,00 · aditivos R$ 50.000,00 · teto vigente R$ 300.000,00');
  });

  it('a contract without addenda: initial equals in force', () => {
    const { container } = render(<ContractSummary contract={{ ...c0106, ceilingCents: 30_000_000, addendaCents: 0 }} ceilingInForceCents={30_000_000} />);
    expect(container).toHaveTextContent('teto inicial R$ 300.000,00 · aditivos R$ 0,00 · teto vigente R$ 300.000,00');
  });
});
