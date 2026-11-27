import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CustomSelect } from './CustomSelect';

describe('CustomSelect', () => {
  const options = [
    { value: '0', label: 'Any', optionLabel: 'Any position' },
    { value: '1', label: 'P1 ★', optionLabel: 'P1 · Carry', badge: 'Natural' },
    { value: '5', label: 'P5', optionLabel: 'P5 · Hard Support' },
  ];

  it('opens a custom portal listbox, displays rich option labels, and selects by click', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(<CustomSelect ariaLabel="Role select" value="0" options={options} onChange={onChange} />);

    const trigger = screen.getByRole('combobox', { name: 'Role select' });
    expect(trigger).toHaveTextContent('Any');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    await user.click(trigger);

    const listbox = screen.getByRole('listbox', { name: 'Role select' });
    expect(listbox).toBeInTheDocument();
    expect(trigger).toHaveAttribute('aria-expanded', 'true');

    const carryOption = screen.getByRole('option', { name: /P1 · Carry/i });
    expect(carryOption).toHaveTextContent('Natural');
    await user.click(carryOption);

    expect(onChange).toHaveBeenCalledWith('1');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('supports keyboard navigation with arrows, Enter, and Escape', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(<CustomSelect ariaLabel="Keyboard select" value="0" options={options} onChange={onChange} />);
    const trigger = screen.getByRole('combobox', { name: 'Keyboard select' });
    trigger.focus();

    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('listbox')).toBeInTheDocument();

    await user.keyboard('{ArrowDown}{Enter}');
    expect(onChange).toHaveBeenCalledWith('1');
    expect(screen.queryByRole('listbox')).toBeNull();

    await user.keyboard('{ArrowDown}{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(trigger).toHaveFocus();
  });
});
