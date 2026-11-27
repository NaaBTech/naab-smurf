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

  it('supports keyboard arrow navigation across analysis tabs and fit sorting in the picker', async () => {
    const user = userEvent.setup();
    render(<Harness initial={createDraftState('quick', 'radiant')} notify={vi.fn()} />);

    const picksTab = screen.getByRole('tab', { name: 'Picks' });
    picksTab.focus();
    fireEvent.keyDown(picksTab, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: /Counters/i })).toHaveAttribute('aria-selected', 'true');

    const sortBtn = screen.getByRole('button', { name: 'A–Z' });
    await user.click(sortBtn);
    expect(screen.getByRole('button', { name: 'Fit order' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('highlights the exact clicked empty position row and blocks shortcuts behind modals', async () => {
    const user = userEvent.setup();
    const { container } = render(<Harness initial={createDraftState('quick', 'radiant')} notify={vi.fn()} />);

    const hardSupportBtn = within(container.querySelector('.team--radiant') as HTMLElement).getByRole('button', {
      name: /Add hard support/i,
    });
    await user.click(hardSupportBtn);
    expect(hardSupportBtn.className).toContain('is-target');
    expect(screen.getByText(/Add to Radiant · Hard Support/i)).toBeInTheDocument();

    // Open Share dialog and ensure `/` does not steal focus out of the modal.
    await user.click(screen.getByRole('button', { name: 'Share draft' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();
    const search = screen.getByRole('searchbox', { name: /Search heroes/i });
    fireEvent.keyDown(window, { key: '/' });
    expect(search).not.toHaveFocus();
  });

  it('keeps All and UNI attribute filters distinct and actually filters Universal heroes', async () => {
    const user = userEvent.setup();
    render(<Harness initial={createDraftState('quick', 'radiant')} notify={vi.fn()} />);

    const attrGroup = screen.getByRole('group', { name: /Primary attribute/i });
    const allBtn = within(attrGroup).getByRole('button', { name: 'All' });
    const uniBtn = within(attrGroup).getByRole('button', { name: 'UNI' });

    expect(allBtn).toHaveAttribute('aria-pressed', 'true');
    expect(allBtn.className).toContain('is-active');
    expect(uniBtn).toHaveAttribute('aria-pressed', 'false');
    expect(uniBtn.className).not.toContain('is-active');

    await user.click(uniBtn);
    await waitFor(() => {
      expect(uniBtn).toHaveAttribute('aria-pressed', 'true');
      expect(uniBtn.className).toContain('is-active');
      expect(allBtn).toHaveAttribute('aria-pressed', 'false');
      expect(allBtn.className).not.toContain('is-active');
      expect(screen.getByRole('button', { name: /Abaddon, Universal/i })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Axe, Strength/i })).toBeNull();
    });

    await user.click(screen.getByRole('button', { name: /Clear filters/i }));
    await waitFor(() => {
      expect(allBtn).toHaveAttribute('aria-pressed', 'true');
      expect(uniBtn).toHaveAttribute('aria-pressed', 'false');
      expect(screen.getByRole('button', { name: /Axe, Strength/i })).toBeInTheDocument();
    });
  });

  it('keeps Draft Lab focused without duplicate rank/advantage clutter and shows the compact footer', () => {
    const onHome = vi.fn();
    const onOpenData = vi.fn();
    const { container } = render(
      <LabPage
        state={createDraftState('quick', 'radiant')}
        apply={vi.fn(() => true)}
        notify={vi.fn()}
        onHome={onHome}
        onOpenData={onOpenData}
        shareNotice={[]}
        onDismissShareNotice={vi.fn()}
      />,
    );

    // No fake Rank <select> and no duplicate Draft Advantage card on the board.
    expect(screen.queryByRole('combobox', { name: /Rank/i })).toBeNull();
    expect(container.querySelector('.advantage-card')).toBeNull();
    expect(container.querySelector('.advantage-mini')).not.toBeNull();

    const footer = screen.getByRole('contentinfo', { name: /Draft Lab footer/i });
    expect(within(footer).getByRole('button', { name: /NaaB Smurf Home/i })).toBeInTheDocument();
    expect(within(footer).getByRole('button', { name: /Data & limits/i })).toBeInTheDocument();
    expect(within(footer).getByRole('link', { name: 'NaaB Tech' })).toHaveAttribute('href', 'https://naabtech.ir');
    expect(within(footer).getAllByRole('listitem')).toHaveLength(5);

    fireEvent.click(within(footer).getByRole('button', { name: /NaaB Smurf Home/i }));
    expect(onHome).toHaveBeenCalledTimes(1);
    fireEvent.click(within(footer).getByRole('button', { name: /Data & limits/i }));
    expect(onOpenData).toHaveBeenCalledTimes(1);
  });

  it('toggles Radiant and Dire cleanly across repeatedly swapped sides and keeps picker and analysis synced', async () => {
    const user = userEvent.setup();
    const { container } = render(<Harness initial={createDraftState('quick', 'radiant')} notify={vi.fn()} />);

    const pickerSwitch = screen.getByRole('group', { name: /Team to add heroes to/i });
    const analysisSwitch = screen.getByRole('group', { name: /Analysis perspective/i });
    const swapBtn = screen.getByRole('button', { name: /Swap sides/i });

    // Place Abaddon on Radiant first.
    await user.click(screen.getByRole('button', { name: /Abaddon, Universal/i }));
    expect(container.querySelector('.team--radiant .pick-hero')?.textContent).toContain('Abaddon');
    expect(within(pickerSwitch).getByRole('button', { name: 'Rad' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(analysisSwitch).getByRole('button', { name: 'Radiant' })).toHaveAttribute('aria-pressed', 'true');

    // First Swap sides -> Abaddon moves to Dire; both HeroPicker & Analysis switch to Dire.
    await user.click(swapBtn);
    expect(container.querySelector('.team--dire .pick-hero')?.textContent).toContain('Abaddon');
    expect(container.querySelector('.team--radiant .pick-hero')).toBeNull();
    expect(within(pickerSwitch).getByRole('button', { name: 'Dire' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(analysisSwitch).getByRole('button', { name: 'Dire' })).toHaveAttribute('aria-pressed', 'true');

    // Second Swap sides -> Abaddon moves back to Radiant; both HeroPicker & Analysis return to Radiant.
    await user.click(swapBtn);
    expect(container.querySelector('.team--radiant .pick-hero')?.textContent).toContain('Abaddon');
    expect(container.querySelector('.team--dire .pick-hero')).toBeNull();
    expect(within(pickerSwitch).getByRole('button', { name: 'Rad' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(analysisSwitch).getByRole('button', { name: 'Radiant' })).toHaveAttribute('aria-pressed', 'true');

    // Switching perspective in Analysis keeps Picker synced in Quick Draft too.
    await user.click(within(analysisSwitch).getByRole('button', { name: 'Dire' }));
    expect(within(pickerSwitch).getByRole('button', { name: 'Dire' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('syncs HeroPicker and Analysis when switching perspective in Ranked All Pick', async () => {
    const user = userEvent.setup();
    render(<Harness initial={createDraftState('allpick', 'radiant')} notify={vi.fn()} />);

    const pickerSwitch = screen.getByRole('group', { name: /Team to add heroes to/i });
    const analysisSwitch = screen.getByRole('group', { name: /Analysis perspective/i });

    await user.click(within(analysisSwitch).getByRole('button', { name: 'Dire' }));
    expect(within(pickerSwitch).getByRole('button', { name: 'Dire' })).toHaveAttribute('aria-pressed', 'true');

    await user.click(within(pickerSwitch).getByRole('button', { name: 'Rad' }));
    expect(within(analysisSwitch).getByRole('button', { name: 'Radiant' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('returns to Board after picking on mobile, auto-assigns best free role, and lets Fit roles rebalance', async () => {
    const user = userEvent.setup();
    const { container } = render(<Harness initial={createDraftState('quick', 'radiant')} notify={vi.fn()} />);

    const nav = screen.getByRole('navigation', { name: /Draft Lab sections/i });
    const strip = screen.getByRole('region', { name: /Draft teams overview/i });
    const search = screen.getByRole('searchbox', { name: /Search heroes/i }) as HTMLInputElement;

    // Open Heroes tab, switch to Dire via the mobile strip, pick Crystal Maiden -> auto-places at P5 Hard Support and returns to Board.
    await user.click(within(nav).getByRole('button', { name: 'Heroes' }));
    expect(container.querySelector('.lab-col--picker')?.getAttribute('data-active')).toBe('true');
    expect(strip.getAttribute('data-visible')).toBe('true');

    await user.click(within(strip).getByRole('button', { name: /Select Dire \(0 of 5\)/i }));
    await user.type(search, 'crystal maiden');
    await user.click(screen.getByRole('button', { name: /Crystal Maiden/i }));

    expect(container.querySelector('.lab-col--board')?.getAttribute('data-active')).toBe('true');
    expect(strip.getAttribute('data-visible')).toBe('false');
    expect(search.value).toBe('');
    const direTeam = container.querySelector('.team--dire') as HTMLElement;
    const cmButton = within(direTeam).getByRole('button', { name: /Target dire Hard Support: Crystal Maiden/i });
    expect(cmButton).toBeInTheDocument();

    // Manually move Crystal Maiden off-role into Carry (P1) -> Off-role hint & Auto-fit Dire roles appear, clicking restores P5.
    const cmSelect = within(direTeam).getByRole('combobox', { name: /Position for Crystal Maiden/i });
    await user.click(cmSelect);
    await user.click(screen.getByRole('option', { name: /P1 · Carry/i }));
    expect(within(direTeam).getByText(/Off-role · usually/i)).toBeInTheDocument();

    const fitBtn = within(direTeam).getByRole('button', { name: /Auto-fit dire roles/i });
    await user.click(fitBtn);
    expect(within(direTeam).getByRole('button', { name: /Target dire Hard Support: Crystal Maiden/i })).toBeInTheDocument();
  });

  it('toggles mobile advanced filters cleanly and reports active filter count', async () => {
    const user = userEvent.setup();
    const { container } = render(<Harness initial={createDraftState('quick', 'radiant')} notify={vi.fn()} />);

    const picker = container.querySelector('.picker') as HTMLElement;
    expect(picker.dataset.filtersOpen).toBe('false');

    const toggle = screen.getByRole('button', { name: /Filters/i });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(picker.dataset.filtersOpen).toBe('true');

    await user.click(screen.getByRole('combobox', { name: 'Position' }));
    await user.click(screen.getByRole('option', { name: /P1 · Carry/i }));
    expect(toggle.textContent).toContain('1');
  });

  it('keeps Captains Mode and Ranked All Pick active when clicking Reset draft', async () => {
    const user = userEvent.setup();
    const { container } = render(<Harness initial={createDraftState('captains', 'radiant')} notify={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: /Abaddon, Universal/i }));
    expect(screen.getByRole('heading', { name: /Turn 2 · Radiant ban/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Reset draft' }));
    expect(screen.getByRole('heading', { name: /Turn 1 · Radiant ban/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Captains Mode' })).toHaveAttribute('aria-pressed', 'true');
    expect(container.querySelector('.ban-portrait')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Ranked All Pick' }));
    await user.click(screen.getByRole('button', { name: /Abaddon, Universal/i }));
    await user.click(screen.getByRole('button', { name: 'Reset draft' }));
    expect(screen.getByRole('heading', { name: /Phase 1 · Revealed picks/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ranked All Pick' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('targets and places revealed All Pick heroes into the clicked position row', async () => {
    const user = userEvent.setup();
    const { container } = render(<Harness initial={createDraftState('allpick', 'radiant')} notify={vi.fn()} />);

    const direTeam = container.querySelector('.team--dire') as HTMLElement;
    const midRow = within(direTeam).getByRole('button', { name: /Add mid/i });
    await user.click(midRow);

    expect(midRow.className).toContain('is-target');
    expect(screen.getByText(/Add revealed pick · Dire · Mid/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Abaddon, Universal/i }));
    expect(within(direTeam).getByRole('button', { name: /Target dire Mid: Abaddon/i })).toBeInTheDocument();
  });

  it('stops an active Captains Mode practice timer when resetting the draft', async () => {
    const user = userEvent.setup();
    render(<Harness initial={createDraftState('captains', 'radiant')} notify={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: /Abaddon, Universal/i }));
    const timerBtn = await screen.findByRole('button', { name: /Practice timer/i });
    await user.click(timerBtn);
    expect(screen.getByRole('button', { name: /Res 2:10/i })).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('button', { name: 'Reset draft' }));
    expect(screen.getByRole('heading', { name: /Turn 1 · Radiant ban/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Axe,/i }));
    expect(await screen.findByRole('button', { name: /Practice timer/i })).toHaveAttribute('aria-pressed', 'false');
  });
});
