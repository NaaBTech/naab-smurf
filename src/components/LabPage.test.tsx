import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createDraftState, executeCommand, type DraftState } from '../domain/draft';
import { LabPage } from './LabPage';

function Harness({
  initial,
  notify,
}: {
  initial: DraftState;
  notify: ReturnType<typeof vi.fn>;
}) {
  const [state, setState] = useState(initial);
  const apply = (command: Parameters<typeof executeCommand>[1]) => {
    const result = executeCommand(state, command);
    if (!result.ok) return false;
    setState(result.state);
    return true;
  };
  return (
    <LabPage
      state={state}
      apply={apply}
      notify={notify as never}
      onHome={vi.fn()}
      onOpenData={vi.fn()}
      shareNotice={[]}
      onDismissShareNotice={vi.fn()}
    />
  );
}

describe('LabPage', () => {
  it('bans the first hero and exposes a reversible turn', async () => {
    const user = userEvent.setup();
    const notify = vi.fn();
    const { container } = render(<Harness initial={createDraftState('captains', 'radiant')} notify={notify} />);
    expect(screen.getByRole('heading', { name: /Turn 1 · Radiant ban/i })).toBeInTheDocument();
    const abaddon = screen.getByRole('button', { name: /Abaddon, Universal/i });
    await user.click(abaddon);
    expect(screen.getByRole('heading', { name: /Turn 2 · Radiant ban/i })).toBeInTheDocument();
    expect(container.querySelector('.ban-portrait')?.getAttribute('title')).toContain('Abaddon');
    expect(notify).toHaveBeenCalledWith(expect.stringContaining('Abaddon banned'), 'info');

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('heading', { name: /Turn 1 · Radiant ban/i })).toBeInTheDocument();
    expect(container.querySelector('.ban-portrait')).toBeNull();
  });

  it('searches heroes by alias and focuses the search box with the slash shortcut', async () => {
    const user = userEvent.setup();
    render(<Harness initial={createDraftState('captains', 'radiant')} notify={vi.fn()} />);
    const search = screen.getByRole('searchbox', { name: /Search heroes/i });
    fireEvent.keyDown(window, { key: '/' });
    expect(search).toHaveFocus();
    await user.type(search, 'anti');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Anti-Mage/i })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Abaddon, Universal/i })).toBeNull();
    });
    await user.clear(search);
    await user.type(search, 'zzzz');
    expect(await screen.findByText(/No heroes match/i)).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: /Clear filters/i })[0]);
    expect(await screen.findByRole('button', { name: /Abaddon, Universal/i })).toBeInTheDocument();
  });

  it('switches the mobile workbench panels without losing the board', async () => {
    const user = userEvent.setup();
    const { container } = render(<Harness initial={createDraftState('captains', 'radiant')} notify={vi.fn()} />);
    const nav = screen.getByRole('navigation', { name: /Draft Lab sections/i });
    await user.click(within(nav).getByRole('button', { name: 'Heroes' }));
    expect(container.querySelector('.lab-col--picker')?.getAttribute('data-active')).toBe('true');
    expect(container.querySelector('.lab-col--board')?.getAttribute('data-active')).toBe('false');
    await user.click(within(nav).getByRole('button', { name: 'Analysis' }));
    expect(container.querySelector('.lab-col--analysis')?.getAttribute('data-active')).toBe('true');
  });

  it('records revealed All Pick heroes for either team without changing your side', async () => {
    const user = userEvent.setup();
    const { container } = render(<Harness initial={createDraftState('allpick', 'radiant')} notify={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: /Abaddon, Universal/i }));
    expect(container.querySelector('.team--radiant .pick-hero')?.textContent).toContain('Abaddon');

    const targetSwitch = screen.getByRole('group', { name: /Team to add heroes to/i });
    await user.click(within(targetSwitch).getByRole('button', { name: 'Dire' }));
    expect(screen.getByText(/Add revealed pick · Dire/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Axe, Strength|Axe, Universal|Axe,/i }));
    expect(container.querySelector('.team--dire .pick-hero')?.textContent).toContain('Axe');
    expect(container.querySelector('.team--radiant .pick-hero')?.textContent).toContain('Abaddon');
  });

  it('adds a quick-draft hero and opens the share dialog with a real payload', async () => {
    const user = userEvent.setup();
    const { container } = render(<Harness initial={createDraftState('quick', 'radiant')} notify={vi.fn()} />);
    expect(screen.getByRole('heading', { name: /Build both sides/i })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Abaddon, Universal/i }));
    expect(container.querySelector('.team--radiant .pick-hero')?.textContent).toContain('Abaddon');

    await user.click(screen.getByRole('button', { name: 'Share draft' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    const url = screen.getByLabelText('Draft link') as HTMLInputElement;
    expect(url.value).toContain('?d=');
    expect(url.value.length).toBeGreaterThan(100);
  });

  it('switches analysis away from Bans when leaving Captains Mode for All Pick', async () => {
    const user = userEvent.setup();
    render(<Harness initial={createDraftState('captains', 'radiant')} notify={vi.fn()} />);
    expect(screen.getByRole('tab', { name: 'Bans' })).toHaveAttribute('aria-selected', 'true');

    await user.click(screen.getByRole('button', { name: 'Ranked All Pick' }));
    expect(screen.getByRole('tab', { name: 'Picks' })).toHaveAttribute('aria-selected', 'true');
  });
});
