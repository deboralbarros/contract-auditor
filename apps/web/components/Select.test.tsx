import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Select } from './Select';

const OPTIONS = [
  { value: '', label: 'Todas' },
  { value: 'HIGH', label: 'Alta' },
  { value: 'MEDIUM', label: 'Média' },
  { value: 'LOW', label: 'Baixa' },
];

function Harness({ onChange = () => {} }: { onChange?: (v: string) => void }) {
  const [v, setV] = useState('');
  return <Select label="Severidade" value={v} onChange={(x) => { setV(x); onChange(x); }} options={OPTIONS} />;
}

describe('Select', () => {
  it('exposes a labelled combobox that starts closed and shows the selected option', () => {
    render(<Harness />);
    const box = screen.getByRole('combobox', { name: 'Severidade' });
    expect(box).toHaveTextContent('Todas');
    expect(box).toHaveAttribute('aria-expanded', 'false');
    expect(box).toHaveAttribute('aria-haspopup', 'listbox');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('opens, lists options with aria-selected, and picks with the mouse', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<Harness onChange={onChange} />);
    const box = screen.getByRole('combobox', { name: 'Severidade' });
    await user.click(box);
    expect(box).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('listbox', { name: 'Severidade' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Todas' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('option', { name: 'Alta' })).toHaveAttribute('aria-selected', 'false');
    await user.click(screen.getByRole('option', { name: 'Alta' }));
    expect(onChange).toHaveBeenCalledWith('HIGH');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(box).toHaveTextContent('Alta');
  });

  it('works from the keyboard: Enter opens, arrows move (aria-activedescendant), Enter picks', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<Harness onChange={onChange} />);
    const box = screen.getByRole('combobox', { name: 'Severidade' });
    box.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(box.getAttribute('aria-activedescendant')).toBe(screen.getByRole('option', { name: 'Média' }).id);
    await user.keyboard('{Enter}');
    expect(onChange).toHaveBeenCalledWith('MEDIUM');
    expect(box).toHaveTextContent('Média');
    // Home/End and typing a letter while open
    await user.keyboard(' ');
    await user.keyboard('{End}');
    expect(box.getAttribute('aria-activedescendant')).toBe(screen.getByRole('option', { name: 'Baixa' }).id);
    await user.keyboard('a');
    expect(box.getAttribute('aria-activedescendant')).toBe(screen.getByRole('option', { name: 'Alta' }).id);
  });

  it('Esc closes without changing the value, and a click outside closes too', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<div><Harness onChange={onChange} /><p>fora</p></div>);
    const box = screen.getByRole('combobox', { name: 'Severidade' });
    await user.click(box);
    await user.keyboard('{ArrowDown}{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(box).toHaveTextContent('Todas');
    expect(onChange).not.toHaveBeenCalled();
    await user.click(box);
    await user.click(screen.getByText('fora'));
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('submits its value with a surrounding form (hidden input) and supports placeholder, disabled and error', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <form>
        <Select label="Status" name="status" defaultValue="" placeholder="Selecione…" options={[{ value: 'OPEN', label: 'Aberta' }]} error="Campo obrigatório" />
        <Select label="Travado" disabled options={OPTIONS} />
      </form>,
    );
    const status = screen.getByRole('combobox', { name: 'Status' });
    expect(status).toHaveTextContent('Selecione…');
    expect(status).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Campo obrigatório')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Travado' })).toBeDisabled();
    await user.click(status);
    await user.click(screen.getByRole('option', { name: 'Aberta' }));
    expect((container.querySelector('input[name="status"]') as HTMLInputElement).value).toBe('OPEN');
  });
});
