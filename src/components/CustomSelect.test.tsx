import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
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

    const trigger = screen.getByRole('combobox', { name: /^Role select:/ });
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
    const trigger = screen.getByRole('combobox', { name: /^Keyboard select:/ });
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

  it('swallows the click that dismisses the menu so it cannot fall through, and stays open through scrolling', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const onOther = vi.fn();

    render(
      <>
        <CustomSelect ariaLabel="Click-through select" value="0" options={options} onChange={onChange} />
        <button type="button" onClick={onOther}>
          Underlying control
        </button>
      </>,
    );

    const trigger = screen.getByRole('combobox', { name: /^Click-through select:/ });
    await user.click(trigger);
    expect(screen.getByRole('listbox')).toBeInTheDocument();

    // Scrolling the page repositions rather than dismisses (jsdom rects are
    // all zero-size, so the trigger is still "in viewport").
    fireEvent.scroll(window);
    expect(screen.getByRole('listbox')).toBeInTheDocument();

    // The outside click closes the menu and must NOT activate what is beneath.
    await user.click(screen.getByRole('button', { name: 'Underlying control' }));
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(onOther).not.toHaveBeenCalled();

    // A subsequent genuine click works normally.
    await user.click(screen.getByRole('button', { name: 'Underlying control' }));
    expect(onOther).toHaveBeenCalledTimes(1);
  });

  it('selects the highlighted option with Space when the menu is open', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(<CustomSelect ariaLabel="Space select" value="0" options={options} onChange={onChange} />);
    const trigger = screen.getByRole('combobox', { name: /^Space select:/ });
    trigger.focus();

    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('listbox')).toBeInTheDocument();

    await user.keyboard('{ArrowDown}{ }');
    expect(onChange).toHaveBeenCalledWith('1');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('opens when its wrapping label caption is clicked', async () => {
    const user = userEvent.setup();
    render(
      <label>
        <span>Position caption</span>
        <CustomSelect ariaLabel="Label select" value="0" options={options} onChange={vi.fn()} />
      </label>,
    );
    const trigger = screen.getByRole('combobox', { name: /^Label select:/ });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    await user.click(screen.getByText('Position caption'));
    expect(screen.getByRole('listbox', { name: 'Label select' })).toBeInTheDocument();
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
  });

  it('opens from closed with Space and with Enter without double-toggling', async () => {
    const user = userEvent.setup();
    render(<CustomSelect ariaLabel="Keys select" value="0" options={options} onChange={vi.fn()} />);
    const trigger = screen.getByRole('combobox', { name: /^Keys select:/ });
    trigger.focus();

    await user.keyboard(' ');
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('listbox')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    await user.keyboard('{Enter}');
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('listbox')).toBeInTheDocument();
  });

  it('does not arm a click-swallower when dismissed with a right-click', async () => {
    const user = userEvent.setup();
    const onOther = vi.fn();

    render(
      <>
        <CustomSelect ariaLabel="Right-click select" value="0" options={options} onChange={vi.fn()} />
        <button type="button" onClick={onOther}>
          Underlying control
        </button>
      </>,
    );

    await user.click(screen.getByRole('combobox', { name: /^Right-click select:/ }));
    expect(screen.getByRole('listbox')).toBeInTheDocument();

    fireEvent.mouseDown(screen.getByRole('button', { name: 'Underlying control' }), { button: 2 });
    expect(screen.queryByRole('listbox')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Underlying control' }));
    expect(onOther).toHaveBeenCalledTimes(1);
  });
});

describe('CustomSelect shortcut containment', () => {
  const options = [
    { value: '0', label: 'Any', optionLabel: 'Any position' },
    { value: '1', label: 'P1', optionLabel: 'P1 · Carry' },
    { value: '5', label: 'P5', optionLabel: 'P5 · Hard Support' },
  ];

  it('does not leak slash or Ctrl/Cmd combos to global handlers while open', async () => {
    const user = userEvent.setup();
    const onWindowKey = vi.fn();
    window.addEventListener('keydown', onWindowKey);
    try {
      render(<CustomSelect ariaLabel="Leak select" value="0" options={options} onChange={vi.fn()} />);
      const trigger = screen.getByRole('combobox', { name: /^Leak select:/ });
      await user.click(trigger);
      expect(screen.getByRole('listbox')).toBeInTheDocument();
      onWindowKey.mockClear();
      fireEvent.keyDown(trigger, { key: '/' });
      fireEvent.keyDown(trigger, { key: 'z', ctrlKey: true });
      fireEvent.keyDown(trigger, { key: 'z', metaKey: true });
      fireEvent.keyDown(trigger, { key: 'ArrowDown' });
      expect(onWindowKey).not.toHaveBeenCalled();
      expect(screen.getByRole('listbox')).toBeInTheDocument();
    } finally {
      window.removeEventListener('keydown', onWindowKey);
    }
  });

  it('mouse-open highlights the selected option', async () => {
    const user = userEvent.setup();
    render(<CustomSelect ariaLabel="Mouse select" value="5" options={options} onChange={vi.fn()} />);
    const trigger = screen.getByRole('combobox', { name: /^Mouse select:/ });
    await user.click(trigger);
    expect(trigger.getAttribute('aria-activedescendant')).toMatch(/-opt-2$/);
    expect(screen.getByRole('option', { name: /P5 · Hard Support/i }).className).toContain('is-focused');
  });

  it('disarms the click-swallower when the dismissing press ends without a click', async () => {
    const user = userEvent.setup();
    const onOther = vi.fn();
    render(
      <>
        <CustomSelect ariaLabel="Disarm select" value="0" options={options} onChange={vi.fn()} />
        <button type="button" onClick={onOther}>
          Underlying control
        </button>
      </>,
    );
    await user.click(screen.getByRole('combobox', { name: /^Disarm select:/ }));
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    const other = screen.getByRole('button', { name: 'Underlying control' });
    // Press and release with no click (drag-off): the swallower must disarm
    // on the following tick instead of eating the next genuine click.
    fireEvent.mouseDown(other, { button: 0, clientX: 10, clientY: 10 });
    expect(screen.queryByRole('listbox')).toBeNull();
    fireEvent.mouseUp(other, { button: 0, clientX: 10, clientY: 10 });
    await new Promise((resolve) => setTimeout(resolve, 10));
    await user.click(other);
    expect(onOther).toHaveBeenCalledTimes(1);
  });
});
