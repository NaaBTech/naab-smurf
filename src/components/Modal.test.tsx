import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Modal } from './Modal';

function StackedHarness() {
  const [outer, setOuter] = useState(false);
  const [inner, setInner] = useState(false);
  return (
    <div data-testid="harness-root">
      <button type="button" onClick={() => setOuter(true)}>
        Open outer
      </button>
      {outer ? (
        <Modal title="Outer dialog" onClose={() => setOuter(false)}>
          <button type="button" onClick={() => setInner(true)}>
            Open inner
          </button>
          <button type="button" onClick={() => setOuter(false)}>
            Close outer
          </button>
          {inner ? (
            <Modal title="Inner dialog" onClose={() => setInner(false)}>
              <button type="button" onClick={() => setInner(false)}>
                Close inner
              </button>
            </Modal>
          ) : null}
        </Modal>
      ) : null}
    </div>
  );
}

describe('Modal stacking', () => {
  it('restores inert and scroll-lock in LIFO order without leaking', async () => {
    const user = userEvent.setup();
    const view = render(<StackedHarness />);
    // Modal inerts every body child except its own backdrop: the harness
    // lives inside RTL's container div, which is the inerted body child.
    const harnessRoot = screen.getByTestId('harness-root').parentElement as HTMLElement;
    expect(document.body.style.overflow).toBe('');

    await user.click(screen.getByRole('button', { name: 'Open outer' }));
    const outerDialog = screen.getByRole('dialog', { name: 'Outer dialog' });
    const outerBackdrop = outerDialog.parentElement as HTMLElement;
    expect(document.body.style.overflow).toBe('hidden');
    expect(harnessRoot.inert).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Open inner' }));
    expect(screen.getByRole('dialog', { name: 'Inner dialog' })).toBeInTheDocument();
    expect(outerBackdrop.inert).toBe(true);
    expect(document.body.style.overflow).toBe('hidden');

    // Closing the inner modal re-enables the outer backdrop and keeps the
    // scroll lock + background inertness while the outer modal stays open.
    await user.click(screen.getByRole('button', { name: 'Close inner' }));
    expect(screen.queryByRole('dialog', { name: 'Inner dialog' })).toBeNull();
    expect(document.body.style.overflow).toBe('hidden');
    expect(harnessRoot.inert).toBe(true);
    expect(outerBackdrop.inert).toBe(false);

    await user.click(screen.getByRole('button', { name: 'Close outer' }));
    expect(screen.queryByRole('dialog', { name: 'Outer dialog' })).toBeNull();
    expect(document.body.style.overflow).toBe('');
    expect(harnessRoot.inert).toBe(false);

    view.unmount();
  });
});

describe('Modal focus restore', () => {
  it('returns focus to the captured trigger on unmount', async () => {
    const user = userEvent.setup();
    function Harness() {
      const [open, setOpen] = useState(false);
      const [trigger, setTrigger] = useState<HTMLElement | null>(null);
      return (
        <div>
          <button
            type="button"
            onClick={(event) => {
              setTrigger(event.currentTarget);
              setOpen(true);
            }}
          >
            Open notes
          </button>
          <button type="button">Elsewhere</button>
          {open ? (
            <Modal title="Notes" onClose={() => setOpen(false)} restoreFocusTo={trigger}>
              <button type="button" onClick={() => setOpen(false)}>
                Close notes
              </button>
            </Modal>
          ) : null}
        </div>
      );
    }
    render(<Harness />);
    const trigger = screen.getByRole('button', { name: 'Open notes' });
    await user.click(trigger);
    expect(screen.getByRole('dialog', { name: 'Notes' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close notes' }));
    expect(trigger).toHaveFocus();
  });
});
