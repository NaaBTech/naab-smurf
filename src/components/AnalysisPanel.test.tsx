import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { HERO_BY_SLUG } from '../data/heroes';
import { DEFAULT_CONTEXT, rankCandidates } from '../domain/analysis';
import { createDraftState, executeCommand, type DraftState } from '../domain/draft';
import type { Position } from '../domain/types';
import { AnalysisPanel } from './AnalysisPanel';

function heroId(slug: string): number {
  const hero = HERO_BY_SLUG.get(slug);
  if (!hero) throw new Error(`Missing test hero ${slug}`);
  return hero.id;
}

function quickState(): DraftState {
  let state = createDraftState('quick', 'radiant');
  const picks: Array<[string, Position]> = [
    ['abaddon', 1],
    ['axe', 2],
    ['bane', 3],
    ['crystal_maiden', 4],
    ['lich', 5],
  ];
  picks.forEach(([slug, position], slot) => {
    const result = executeCommand(state, {
      type: 'pick',
      side: 'radiant',
      heroId: heroId(slug),
      slot,
      position,
    });
    if (!result.ok) throw new Error(result.error);
    state = result.state;
  });
  return state;
}

function renderPanel(state: DraftState, position: Position | 0, replaceHeroId: number | null) {
  return render(
    <AnalysisPanel
      state={state}
      side="radiant"
      onSideChange={vi.fn()}
      context={DEFAULT_CONTEXT}
      position={position}
      onPositionChange={vi.fn()}
      onPick={vi.fn()}
      onBan={vi.fn()}
      onOpenData={vi.fn()}
      replaceHeroId={replaceHeroId}
    />,
  );
}

function firstCard(container: HTMLElement): HTMLElement {
  const card = container.querySelector('.rec-card');
  if (!card) throw new Error('No recommendation card rendered');
  return card as HTMLElement;
}

describe('AnalysisPanel replace seam', () => {
  it('keeps a full Quick team actionable when a target occupant will be replaced', () => {
    const state = quickState();
    const { container } = renderPanel(state, 1, heroId('abaddon'));
    const action = within(firstCard(container)).getByRole('button', { name: 'Replace on Radiant' });
    expect(action).toBeEnabled();
  });

  it('scores as an addition when the position filter is not the target occupant position', () => {
    const state = quickState();
    // Target occupant is Abaddon at P1; filtering P2 (occupied by Axe) must
    // count Abaddon as an ally, i.e. rank with replaceHeroId null.
    const expected = rankCandidates(state, 'radiant', DEFAULT_CONTEXT, {
      position: 2,
      limit: 30,
      worstLimit: 5,
      replaceHeroId: null,
    }).picks[0];
    const { container } = renderPanel(state, 2, heroId('abaddon'));
    const card = firstCard(container);
    expect(card.textContent).toContain(expected.hero.name);
    expect(within(card).getByRole('img', { name: `Draft Fit ${expected.score} out of 100` })).toBeInTheDocument();
    // The action still replaces the target occupant, so the label says so.
    expect(within(card).getByRole('button', { name: 'Replace on Radiant' })).toBeEnabled();
  });

  it('scores as a replacement when the filter matches the target occupant position', () => {
    const state = quickState();
    const expected = rankCandidates(state, 'radiant', DEFAULT_CONTEXT, {
      position: 1,
      limit: 30,
      worstLimit: 5,
      replaceHeroId: heroId('abaddon'),
    }).picks[0];
    const { container } = renderPanel(state, 1, heroId('abaddon'));
    const card = firstCard(container);
    expect(card.textContent).toContain(expected.hero.name);
    expect(within(card).getByRole('img', { name: `Draft Fit ${expected.score} out of 100` })).toBeInTheDocument();
  });

  it('reports a full ban list before any lineup-full reason in ban-entry mode', () => {
    let state = createDraftState('allpick', 'radiant');
    const slugs = [
      'abaddon', 'alchemist', 'ancient_apparition', 'antimage', 'arc_warden', 'axe', 'bane',
      'batrider', 'beastmaster', 'bloodseeker', 'bounty_hunter', 'brewmaster', 'bristleback',
      'broodmother', 'centaur', 'chaos_knight',
    ];
    for (const slug of slugs) {
      const result = executeCommand(state, { type: 'rapBan', heroId: heroId(slug) });
      if (!result.ok) throw new Error(result.error);
      state = result.state;
    }
    render(
      <AnalysisPanel
        state={state}
        side="radiant"
        onSideChange={vi.fn()}
        context={DEFAULT_CONTEXT}
        position={0}
        onPositionChange={vi.fn()}
        onPick={vi.fn()}
        onBan={vi.fn()}
        onOpenData={vi.fn()}
        banEntry
      />,
    );
    expect(
      screen.getAllByRole('button', { name: /Record ban unavailable: Ban list full — clear a recorded ban\./ })[0],
    ).toBeDisabled();
  });

  it('does not auto-switch tabs while focus is inside the panel', async () => {
    const user = userEvent.setup();
    const captains = createDraftState('captains', 'radiant');
    const props = {
      side: 'radiant' as const,
      onSideChange: vi.fn(),
      context: DEFAULT_CONTEXT,
      position: 0 as const,
      onPositionChange: vi.fn(),
      onPick: vi.fn(),
      onBan: vi.fn(),
      onOpenData: vi.fn(),
    };
    const { rerender } = render(<AnalysisPanel state={captains} {...props} />);
    expect(screen.getByRole('tab', { name: 'Bans' })).toHaveAttribute('aria-selected', 'true');
    await user.click(screen.getByRole('button', { name: 'Dire' }));
    // Mode change would normally re-derive the Picks tab; focus is inside.
    rerender(<AnalysisPanel state={createDraftState('quick', 'radiant')} {...props} />);
    expect(screen.getByRole('tab', { name: 'Bans' })).toHaveAttribute('aria-selected', 'true');
  });
});
