import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LoginPage from '@/app/login/page';

const login = vi.fn();
vi.mock('@/app/login/actions', () => ({ login: (...args: unknown[]) => login(...args) }));

beforeEach(() => login.mockReset());

describe('login after a wrong password', () => {
  it('keeps the typed e-mail, clears only the password and returns the focus to it', async () => {
    login.mockResolvedValue({ error: 'E-mail ou senha inválidos.' });
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.type(screen.getByLabelText('E-mail'), 'auditor.sul@auditor.local');
    await user.type(screen.getByLabelText('Senha', { exact: true }), 'errada');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('E-mail ou senha inválidos.');
    await waitFor(() => expect(screen.getByLabelText('Senha', { exact: true })).toHaveFocus());
    expect(screen.getByLabelText('E-mail')).toHaveValue('auditor.sul@auditor.local');
    expect(screen.getByLabelText('Senha', { exact: true })).toHaveValue('');
    expect(login).toHaveBeenCalledTimes(1);
  });

  it('a second wrong attempt behaves the same (the error object is new each time)', async () => {
    login.mockImplementation(async () => ({ error: 'E-mail ou senha inválidos.' }));
    const user = userEvent.setup();
    render(<LoginPage />);
    await user.type(screen.getByLabelText('E-mail'), 'gestor.sul@auditor.local');
    for (const pw of ['um', 'dois']) {
      await user.type(screen.getByLabelText('Senha', { exact: true }), pw);
      await user.click(screen.getByRole('button', { name: 'Entrar' }));
      await waitFor(() => expect(login).toHaveBeenCalled());
      await waitFor(() => expect(screen.getByLabelText('Senha', { exact: true })).toHaveValue(''));
      expect(screen.getByLabelText('E-mail')).toHaveValue('gestor.sul@auditor.local');
    }
    expect(login).toHaveBeenCalledTimes(2);
  });
});
