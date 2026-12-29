import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DATASET } from '../data/dataset';
import { HERO_BY_SLUG } from '../data/heroes';
import { createDraftState, executeCommand, exportDraftCore } from '../domain/draft';
import { LabShell } from './LabShell';

const STORAGE_KEY = 'naab-smurf.draft.v1';

describe('LabShell autosave protection', () => {
  beforeEach(() => {
    localStorage.clear();
    window.history.replaceState(null, '', '/lab');
  });
  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  it('does not resurrect a draft cleared by another tab inside the autosave debounce', () => {
    vi.useFakeTimers();
    const abaddon = HERO_BY_SLUG.get('abaddon')!;
    const picked = executeCommand(createDraftState('quick', 'radiant'), {
      type: 'pick',
      side: 'radiant',
      heroId: abaddon.id,
      slot: 0,
    });
    if (!picked.ok) throw new Error(picked.error);
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ dataset: DATASET.id, patch: DATASET.gamePatch, core: exportDraftCore(picked.state) }),
    );

    render(
      <LabShell
        initialMode={null}
        hadLegacyLabMigration={false}
        onConsumedInitialMode={vi.fn()}
        notify={vi.fn()}
        onHome={vi.fn()}
        onOpenData={vi.fn()}
      />,
    );
    expect(screen.getByRole('heading', { name: /Build both sides/i })).toBeInTheDocument();

    // Another tab clears the saved draft before this tab's 280ms autosave
    // timer fires; the timer must re-check protection instead of writing
    // the on-screen draft back.
    act(() => {
      localStorage.removeItem(STORAGE_KEY);
      window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY, newValue: null }));
    });
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('does not overwrite another tab’s saved draft when dismissing the conflict banner on an empty board', () => {
    const abaddon = HERO_BY_SLUG.get('abaddon')!;
    const picked = executeCommand(createDraftState('quick', 'radiant'), {
      type: 'pick',
      side: 'radiant',
      heroId: abaddon.id,
      slot: 0,
    });
    if (!picked.ok) throw new Error(picked.error);
    const externalValue = JSON.stringify({
      dataset: DATASET.id,
      patch: DATASET.gamePatch,
      core: exportDraftCore(picked.state),
    });

    render(
      <LabShell
        initialMode={null}
        hadLegacyLabMigration={false}
        onConsumedInitialMode={vi.fn()}
        notify={vi.fn()}
        onHome={vi.fn()}
        onOpenData={vi.fn()}
      />,
    );
    act(() => {
      localStorage.setItem(STORAGE_KEY, externalValue);
      window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY, newValue: externalValue }));
    });
    expect(screen.getByRole('button', { name: /Dismiss and keep the saved draft/i })).toBeInTheDocument();

    act(() => {
      screen.getByRole('button', { name: /Dismiss and keep the saved draft/i }).click();
    });
    expect(localStorage.getItem(STORAGE_KEY)).toBe(externalValue);
  });
});
