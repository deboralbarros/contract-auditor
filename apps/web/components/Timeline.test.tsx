import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Timeline, type TimelineData } from './Timeline';

const data: TimelineData = {
  at: '2025-06-10',
  stateAt: { status: 'SUSPENDED', ceilingCents: 80_000_000, pricesInForce: [{ itemCode: 'LMP-001', unitCents: 500, validFrom: '2024-06-01', addendumNo: 0 }] },
  events: [
    { type: 'START', title: 'Início da vigência', description: 'Vigência original', effectiveFrom: '2024-06-01', effectiveTo: '2026-05-31', amountCents: null, inForce: true },
    { type: 'SUSPENSION', title: 'Suspensão', description: 'Execução suspensa', effectiveFrom: '2025-05-15', effectiveTo: '2025-07-14', amountCents: null, inForce: true },
    { type: 'EXTENSION', title: 'Prorrogação de prazo', description: 'Prazo prorrogado', effectiveFrom: '2026-06-01', effectiveTo: '2027-02-28', amountCents: null, inForce: false },
    { type: 'ADDENDUM_VALUE', title: 'Aditivo financeiro 1', description: 'Acréscimo', effectiveFrom: '2024-06-01', effectiveTo: null, amountCents: 5_000_000, inForce: true, evidence: { dateBasis: 'ASSUMED_FROM_START' } },
  ],
};

describe('Timeline', () => {
  it('highlights exactly the versions in force on the competence date', () => {
    render(<Timeline data={data} />);
    const bars = screen.getAllByTitle(/em vigor na competência/);
    expect(bars.map((b) => b.getAttribute('title')!.split(':')[0]).sort()).toEqual(['Aditivo financeiro 1', 'Suspensão', 'Vigência original']);
    expect(screen.getByTitle(/^Prorrogação de prazo:/).getAttribute('title')).not.toContain('em vigor');
    expect(screen.getByTitle(/^Prorrogação de prazo:/)).not.toHaveClass('inforce');
    expect(bars.every((b) => b.classList.contains('inforce'))).toBe(true);
  });

  it('shows the competence, the status, the legend and the original term wording', () => {
    render(<Timeline data={data} />);
    const region = screen.getByRole('region', { name: 'Linha do tempo contratual' });
    expect(region).toHaveTextContent('Competência 10/06/2025');
    expect(region).toHaveTextContent('Suspenso');
    expect(region).toHaveTextContent('Azul = em vigor na competência · Cinza = fora de vigor · Vermelho = suspensão');
    expect(screen.getByText('Vigência original')).toBeInTheDocument();
    expect(screen.queryByText('Início da vigência')).not.toBeInTheDocument();
  });

  it('writes the dates of each bar and flags the addendum whose effect date is not stated', () => {
    render(<Timeline data={data} />);
    expect(screen.getByText('15/05/2025 → 14/07/2025')).toBeInTheDocument();
    expect(screen.getAllByText('Data de efeito não informada · revisão humana')).toHaveLength(1);
  });
});

describe('Timeline situation label', () => {
  it.each([
    ['IN_FORCE', 'Vigente'],
    ['BEFORE_START', 'Ainda não iniciado'],
    ['SUSPENDED', 'Suspenso'],
    ['AFTER_TERMINATION_CUTOFF', 'Após a data de corte do encerramento'],
    ['AFTER_END', 'Após o fim da vigência'],
  ])('%s is shown as "%s", never as the raw code', (status, label) => {
    render(<Timeline data={{ ...data, stateAt: { ...data.stateAt, status } }} />);
    const region = screen.getByRole('region', { name: 'Linha do tempo contratual' });
    expect(region).toHaveTextContent(`situação: ${label}`);
    expect(region).not.toHaveTextContent(status);
  });
});

describe('Timeline legend', () => {
  it('describes the competence marker as it is drawn (a solid dark line, not "tracejada")', () => {
    render(<Timeline data={data} />);
    const region = screen.getByRole('region', { name: 'Linha do tempo contratual' });
    expect(region).toHaveTextContent('(linha escura)');
    expect(region).not.toHaveTextContent('tracejada');
  });
});

