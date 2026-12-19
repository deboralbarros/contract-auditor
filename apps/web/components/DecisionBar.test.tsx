import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DecisionBar } from './DecisionBar';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

const props = { exceptionId: 'ex-1', version: 3, ruleCode: 'PRICE_MISMATCH', canApprove: false, canReject: true };
const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset().mockResolvedValue({ ok: true, status: 200, json: async () => ({}) });
  vi.stubGlobal('fetch', fetchMock);
  refresh.mockClear();
});

async function openModal() {
  const user = userEvent.setup();
  render(<DecisionBar {...props} />);
  await user.click(screen.getByRole('button', { name: /Rejeitar/ }));
  return { user, dialog: screen.getByRole('dialog', { name: 'Rejeitar exceção' }) };
}

describe('DecisionBar rejection modal', () => {
  it('only offers the actions the role allows', () => {
    render(<DecisionBar {...props} canApprove canReject={false} />);
    expect(screen.getByRole('button', { name: 'Aprovar exceção' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Rejeitar/ })).not.toBeInTheDocument();
  });

  it('"Outro" requires a comment of at least 10 characters before it can be confirmed', async () => {
    const { user, dialog } = await openModal();
    const confirm = screen.getByRole('button', { name: 'Confirmar rejeição' });
    expect(confirm).toBeEnabled(); // default reason does not need a comment
    await user.click(screen.getByRole('combobox', { name: 'Motivo' }));
    await user.click(screen.getByRole('option', { name: 'Outro (explicar)' }));
    expect(confirm).toBeDisabled();
    expect(dialog).toHaveTextContent('obrigatório, mín. 10 caracteres');
    await user.type(screen.getByLabelText(/Comentário/), 'curto');
    expect(confirm).toBeDisabled();
    await user.type(screen.getByLabelText(/Comentário/), ' agora ficou longo');
    expect(confirm).toBeEnabled();
  });

  it('sends the version the user saw, the reason and the contested rule', async () => {
    const { user } = await openModal();
    await user.click(screen.getByRole('combobox', { name: 'Motivo' }));
    await user.click(screen.getByRole('option', { name: 'Outro (explicar)' }));
    await user.type(screen.getByLabelText(/Comentário/), 'Preço renegociado por e-mail.');
    await user.click(screen.getByRole('button', { name: 'Confirmar rejeição' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/bff/exceptions/ex-1/decision');
    expect(JSON.parse(init.body)).toEqual({ outcome: 'REJECTED', reasonCode: 'OTHER', comment: 'Preço renegociado por e-mail.', contestedRule: 'PRICE_MISMATCH', expectedVersion: 3 });
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it('a 409 shows the conflict message and keeps the modal open', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 409, json: async () => ({ message: 'x' }) });
    const { user } = await openModal();
    await user.click(screen.getByRole('button', { name: 'Confirmar rejeição' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Esta exceção já foi decidida ou mudou');
    expect(screen.getByRole('dialog', { name: 'Rejeitar exceção' })).toBeInTheDocument();
  });

  it('validation (400) and server errors show a generic pt-BR message, not the raw server text', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500, json: async () => ({ message: 'Internal server error' }) });
    const { user } = await openModal();
    await user.click(screen.getByRole('button', { name: 'Confirmar rejeição' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível registrar a decisão');
    expect(screen.getByRole('alert')).not.toHaveTextContent('Internal');
  });
});
