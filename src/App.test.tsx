import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';
import { DATASET } from './data/dataset';
import { HERO_BY_SLUG } from './data/heroes';
import { createDraftState, executeCommand, exportDraftCore, type DraftState } from './domain/draft';
import { encodeDraft } from './domain/share';

const STORAGE_KEY = 'naab-smurf.draft.v1';

function heroId(slug: string): number {
  const hero = HERO_BY_SLUG.get(slug);
  if (!hero) throw new Error(`Missing test hero ${slug}`);
  return hero.id;
}

function quickDraftWith(slug: string): DraftState {
  const result = executeCommand(createDraftState('quick', 'radiant'), {
    type: 'pick',
    side: 'radiant',
    heroId: heroId(slug),
    slot: 0,
  });
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

function fireStorageEvent(newValue: string) {
  act(() => {
    const event = new StorageEvent('storage', { key: STORAGE_KEY, newValue });
    window.dispatchEvent(event);
  });
}

function captainsDraftWithBan(slug: string): DraftState {
  const result = executeCommand(createDraftState('captains', 'radiant'), {
    type: 'ban',
    side: 'radiant',
    heroId: heroId(slug),
  });
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '', '/');
});

describe('App routing and restore', () => {
  it('opens the Draft Lab on the clean /lab route in Quick Draft', async () => {
    window.history.replaceState(null, '', '/lab');
    render(<App />);

    expect(
      await screen.findByRole('heading', { name: /Build both sides/i }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe('/lab');
    expect(window.location.hash).toBe('');
    expect(screen.getByRole('button', { name: 'Quick Draft' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Captains Mode' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('navigates from the homepage to /lab without a hash and starts Quick Draft', async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(screen.getByRole('heading', { name: /Read the draft/i })).toBeInTheDocument();

    await user.click(screen.getAllByRole('link', { name: /Open Draft Lab/i })[0]);

    expect(window.location.pathname).toBe('/lab');
    expect(window.location.hash).toBe('');
    expect(
      await screen.findByRole('heading', { name: /Build both sides/i }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Quick Draft' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('keeps a saved draft when the dataset has been refreshed', async () => {
    const core = exportDraftCore(quickDraftWith('abaddon'));
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ dataset: 'naab-older-dataset', patch: '7.41', core }),
    );
    window.history.replaceState(null, '', '/lab');

    render(<App />);

    expect(
      await screen.findByRole('heading', { name: /Build both sides/i }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect((await screen.findAllByText('Abaddon')).length).toBeGreaterThan(0);
    expect(await screen.findByText(/restored from dataset naab-older-dataset/i)).toBeInTheDocument();
  });

  it('does not let a saved Captains Mode draft override the Quick Draft default', async () => {
    const user = userEvent.setup();
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        dataset: DATASET.id,
        patch: DATASET.gamePatch,
        core: exportDraftCore(captainsDraftWithBan('abaddon')),
      }),
    );
    window.history.replaceState(null, '', '/lab');

    render(<App />);

    expect(
      await screen.findByRole('heading', { name: /Build both sides/i }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Quick Draft' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByText(/A saved Captains Mode draft is still on this device/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Restore' }));

    expect(
      await screen.findByRole('heading', { name: /Turn 2 · Radiant ban/i }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Captains Mode' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('migrates a legacy hash share link to the clean lab route', async () => {
    const payload = encodeDraft(quickDraftWith('abaddon'));
    window.history.replaceState(null, '', `/?d=${payload}#/lab`);

    render(<App />);

    expect(
      await screen.findByRole('heading', { name: /Build both sides/i }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect((await screen.findAllByText('Abaddon')).length).toBeGreaterThan(0);
    expect(window.location.pathname).toBe('/lab');
    expect(window.location.search).toBe('');
    expect(window.location.hash).toBe('');
  });

  it('stays in the Lab when an in-page anchor changes the hash', async () => {
    window.history.replaceState(null, '', '/lab');
    render(<App />);
    await screen.findByRole('heading', { name: /Build both sides/i }, { timeout: 5000 });

    window.location.hash = '#main';
    window.dispatchEvent(new Event('hashchange'));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Build both sides/i })).toBeInTheDocument();
    });
    expect(screen.queryByRole('heading', { name: /Read the draft/i })).toBeNull();
  });

  it('reports an unreadable share link and starts a clean draft', async () => {
    window.history.replaceState(null, '', '/?d=not-a-payload');
    render(<App />);

    await screen.findByRole('heading', { name: /Build both sides/i }, { timeout: 5000 });
    expect(await screen.findByText(/could not be read/i)).toBeInTheDocument();
    expect(window.location.search).toBe('');
    expect(window.location.pathname).toBe('/lab');
  });

  it('redirects unknown paths to home without overwriting the URL to /lab', () => {
    window.history.replaceState(null, '', '/captains#123');
    render(<App />);

    expect(screen.getByRole('heading', { name: /Read the draft/i })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/');
  });

  it('preserves an existing saved Quick Draft when previewing Captains Mode before acting', async () => {
    const user = userEvent.setup();
    const saved = {
      dataset: DATASET.id,
      patch: DATASET.gamePatch,
      core: exportDraftCore(quickDraftWith('abaddon')),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));

    render(<App />);
    const deck = document.querySelector('#draft-lab') as HTMLElement;
    await user.click(deck.querySelector('a.mode-card')!);
    expect(
      await screen.findByRole('heading', { name: /Turn 1 · Radiant ban/i }, { timeout: 5000 }),
    ).toBeInTheDocument();

    // Wait past the 280ms autosave debounce: the saved Quick Draft must still be intact.
    await new Promise((resolve) => setTimeout(resolve, 350));
    const after = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    expect(after.core?.mode).toBe('quick');
    expect(after.core?.log).toHaveLength(1);
  });

  it('keeps Captains Mode and Ranked All Pick active across page refreshes via URL mode', async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, '', '/lab');
    const first = render(<App />);

    await user.click(await screen.findByRole('button', { name: 'Captains Mode' }));
    expect(window.location.search).toBe('?mode=captains');
    await user.click(screen.getByRole('button', { name: /Abaddon, Universal/i }));
    await new Promise((resolve) => setTimeout(resolve, 350));
    first.unmount();

    // Simulated refresh at `/lab?mode=captains` must stay in Captains Mode and keep the turn.
    render(<App />);
    expect(await screen.findByRole('heading', { name: /Turn 2 · Radiant ban/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Captains Mode' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('ignores and cleans up an empty saved Ranked All Pick draft instead of showing a stale banner', async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        dataset: DATASET.id,
        patch: DATASET.gamePatch,
        core: exportDraftCore(createDraftState('allpick', 'radiant')),
      }),
    );
    window.history.replaceState(null, '', '/lab');

    render(<App />);

    expect(
      await screen.findByRole('heading', { name: /Build both sides/i }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/still on this device/i)).toBeNull();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('does not persist a blank draft when switching to Ranked All Pick without acting', async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, '', '/lab');
    const first = render(<App />);

    await user.click(await screen.findByRole('button', { name: 'Ranked All Pick' }));
    await new Promise((resolve) => setTimeout(resolve, 350));
    first.unmount();

    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();

    window.history.replaceState(null, '', '/lab');
    render(<App />);
    expect(
      await screen.findByRole('heading', { name: /Build both sides/i }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/still on this device/i)).toBeNull();
  });

  it('opens Draft Blitz on /blitz and practices a matchup in Quick Draft without leaving an untouched save', async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, '', '/blitz');
    render(<App />);

    expect(await screen.findByRole('heading', { name: 'Draft Blitz' }, { timeout: 5000 })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Start Draft Blitz/i }));
    const buttons = screen.getByRole('group', { name: /Candidate heroes/i }).querySelectorAll('button');
    await user.click(buttons[0]);
    await user.click(screen.getByRole('button', { name: 'Finish' }));
    await user.click(screen.getByRole('button', { name: /Practice in Lab/i }));

    expect(await screen.findByRole('heading', { name: /Build both sides/i }, { timeout: 5000 })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/lab');
    expect(document.title).toContain('Draft Lab');
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();

    // Navigating back to Draft Blitz and launching another Practice in Lab
    // must not leave an untouched phantom draft banner behind.
    const nav = screen.getByRole('navigation', { name: /Draft tools/i });
    await user.click(within(nav).getByRole('link', { name: /Draft Blitz/i }));
    expect(await screen.findByRole('heading', { name: 'Draft Blitz' }, { timeout: 5000 })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Start Draft Blitz/i }));
    await user.click(screen.getByRole('group', { name: /Candidate heroes/i }).querySelectorAll('button')[0]);
    await user.click(screen.getByRole('button', { name: 'Finish' }));
    await user.click(screen.getByRole('button', { name: /Practice in Lab/i }));

    expect(await screen.findByRole('heading', { name: /Build both sides/i }, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByText(/still on this device/i)).toBeNull();
  });

  it('offers to restore an earlier Quick Draft without contradiction when seeding from Draft Blitz', async () => {
    const user = userEvent.setup();
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        dataset: DATASET.id,
        patch: DATASET.gamePatch,
        core: exportDraftCore(quickDraftWith('invoker')),
      }),
    );
    window.history.replaceState(null, '', '/blitz');
    render(<App />);

    expect(await screen.findByRole('heading', { name: 'Draft Blitz' }, { timeout: 5000 })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Start Draft Blitz/i }));
    await user.click(screen.getByRole('group', { name: /Candidate heroes/i }).querySelectorAll('button')[0]);
    await user.click(screen.getByRole('button', { name: 'Finish' }));
    await user.click(screen.getByRole('button', { name: /Practice in Lab/i }));

    expect(await screen.findByText(/A saved Quick Draft draft is still on this device/i, undefined, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByText(/opened a hero setup from outside Draft Lab/i)).toBeInTheDocument();
    expect(screen.queryByText(/opens in Quick Draft by default/i)).toBeNull();
  });

  it('keeps the top Draft Lab / Meta / Draft Blitz switcher persistent across tool routes', async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, '', '/lab');
    render(<App />);

    expect(await screen.findByRole('heading', { name: /Build both sides/i }, { timeout: 5000 })).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: /Draft tools/i });
    expect(nav).toBeInTheDocument();

    await user.click(within(nav).getByRole('link', { name: /^Meta$/ }));
    expect(await screen.findByRole('heading', { name: 'Meta Snapshot' }, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: /Draft tools/i })).toBeInTheDocument();

    await user.click(
      within(screen.getByRole('navigation', { name: /Draft tools/i })).getByRole('link', { name: /Draft Blitz/i }),
    );
    expect(await screen.findByRole('heading', { name: 'Draft Blitz' }, { timeout: 5000 })).toBeInTheDocument();
  });

  it('opens Draft Blitz directly on /blitz', async () => {
    window.history.replaceState(null, '', '/blitz');
    render(<App />);

    expect(await screen.findByRole('heading', { name: 'Draft Blitz' }, { timeout: 5000 })).toBeInTheDocument();
    expect(document.title).toContain('Draft Blitz');
    expect(screen.getByRole('button', { name: /Start Draft Blitz/i })).toBeInTheDocument();
  });

  it('consumes legacy #/lab migration state when returning to home and opening /lab again', async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, '', '/#/lab');
    render(<App />);

    expect(
      await screen.findByRole('heading', { name: /Build both sides/i }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe('/lab');
    expect(window.location.hash).toBe('');

    await user.click(screen.getByRole('link', { name: /Back to NaaB Smurf home/i }));
    expect(screen.getByRole('heading', { name: /Read the draft/i })).toBeInTheDocument();

    await user.click(screen.getAllByRole('link', { name: /Open Draft Lab/i })[0]);
    expect(
      await screen.findByRole('heading', { name: /Build both sides/i }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe('/lab');
  });

  it('protects an existing saved draft and offers Restore when opening a shared link', async () => {
    const user = userEvent.setup();
    const saved = {
      dataset: DATASET.id,
      patch: DATASET.gamePatch,
      core: exportDraftCore(quickDraftWith('invoker')),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));

    const payload = encodeDraft(quickDraftWith('abaddon'));
    window.history.replaceState(null, '', `/lab?d=${payload}`);
    render(<App />);

    expect(await screen.findByRole('heading', { name: /Build both sides/i }, { timeout: 5000 })).toBeInTheDocument();
    expect((await screen.findAllByText('Abaddon')).length).toBeGreaterThan(0);
    expect(screen.getByText(/A saved Quick Draft draft is still on this device/i)).toBeInTheDocument();
    expect(screen.getByText(/You opened a shared draft link/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Restore' }));
    expect((await screen.findAllByText('Invoker')).length).toBeGreaterThan(0);
  });

  it('keeps the saved draft intact when the saved-draft banner is dismissed without editing', async () => {
    const user = userEvent.setup();
    const invoker = HERO_BY_SLUG.get('invoker')!;
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        dataset: DATASET.id,
        patch: DATASET.gamePatch,
        core: exportDraftCore(quickDraftWith('invoker')),
      }),
    );

    const payload = encodeDraft(quickDraftWith('abaddon'));
    window.history.replaceState(null, '', `/lab?d=${payload}`);
    render(<App />);

    expect(await screen.findByRole('heading', { name: /Build both sides/i }, { timeout: 5000 })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Dismiss saved draft notice' }));
    // Past the autosave debounce the saved Invoker draft must still be there,
    // not overwritten by the shared Abaddon view the user merely looked at.
    await new Promise((resolve) => setTimeout(resolve, 350));
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as {
      core?: { radiant?: { picks?: Array<{ heroId: number } | null> } };
    };
    const picks = (stored.core?.radiant?.picks ?? []).filter(Boolean);
    expect(picks.map((pick) => pick!.heroId)).toContain(invoker.id);
    expect(picks).toHaveLength(1);
  });

  it('offers the externally saved draft when another tab writes to storage', async () => {
    window.history.replaceState(null, '', '/lab');
    render(<App />);
    expect(await screen.findByRole('heading', { name: /Build both sides/i }, { timeout: 5000 })).toBeInTheDocument();

    const externalCore = exportDraftCore(quickDraftWith('invoker'));
    const newValue = JSON.stringify({ dataset: DATASET.id, patch: DATASET.gamePatch, core: externalCore });
    fireStorageEvent(newValue);

    expect(await screen.findByText(/A saved Quick Draft draft is still on this device/i)).toBeInTheDocument();
  });

  it('pauses autosave after a cross-tab write even if this tab already edited, and does not overwrite on unmount', async () => {
    const user = userEvent.setup();
    const axe = HERO_BY_SLUG.get('axe')!;
    const invoker = HERO_BY_SLUG.get('invoker')!;
    window.history.replaceState(null, '', '/lab');
    const view = render(<App />);
    expect(await screen.findByRole('heading', { name: /Build both sides/i }, { timeout: 5000 })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Axe,/i }));
    await new Promise((resolve) => setTimeout(resolve, 350));

    const externalCore = exportDraftCore(quickDraftWith('invoker'));
    const newValue = JSON.stringify({ dataset: DATASET.id, patch: DATASET.gamePatch, core: externalCore });
    localStorage.setItem(STORAGE_KEY, newValue);
    fireStorageEvent(newValue);

    expect(await screen.findByText(/A saved Quick Draft draft is still on this device/i)).toBeInTheDocument();

    // Unmount and wait past debounce: Invoker from the other tab must survive, not be overwritten by Axe.
    view.unmount();
    await new Promise((resolve) => setTimeout(resolve, 350));
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as {
      core?: { radiant?: { picks?: Array<{ heroId: number } | null> } };
    };
    const pickIds = (stored.core?.radiant?.picks ?? []).filter(Boolean).map((p) => p!.heroId);
    expect(pickIds).toContain(invoker.id);
    expect(pickIds).not.toContain(axe.id);
  });

  it('keeps the local saved draft protected when navigating back via popstate to a shared link after editing', async () => {
    const user = userEvent.setup();
    const axe = HERO_BY_SLUG.get('axe')!;
    const abaddon = HERO_BY_SLUG.get('abaddon')!;
    window.history.replaceState(null, '', '/lab');
    const view = render(<App />);
    expect(await screen.findByRole('heading', { name: /Build both sides/i }, { timeout: 5000 })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Axe,/i }));
    await new Promise((resolve) => setTimeout(resolve, 350));

    const payload = encodeDraft(quickDraftWith('abaddon'));
    act(() => {
      window.history.pushState(null, '', `/lab?d=${payload}`);
      window.dispatchEvent(new PopStateEvent('popstate'));
    });

    expect((await screen.findAllByText('Abaddon')).length).toBeGreaterThan(0);
    await new Promise((resolve) => setTimeout(resolve, 350));
    view.unmount();

    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as {
      core?: { radiant?: { picks?: Array<{ heroId: number } | null> } };
    };
    const pickIds = (stored.core?.radiant?.picks ?? []).filter(Boolean).map((p) => p!.heroId);
    expect(pickIds).toContain(axe.id);
    expect(pickIds).not.toContain(abaddon.id);
  });

  it('does not force scroll-to-top on Back/Forward (popstate) navigation', async () => {
    window.history.replaceState(null, '', '/lab');
    render(<App />);
    expect(await screen.findByRole('heading', { name: /Build both sides/i }, { timeout: 5000 })).toBeInTheDocument();

    vi.mocked(window.scrollTo).mockClear();
    act(() => {
      window.history.pushState(null, '', '/');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });

    expect(await screen.findByRole('heading', { name: /Read the draft/i }, { timeout: 5000 })).toBeInTheDocument();
    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  it('places both combo partners on Radiant when practicing a Combo Partner from Draft Blitz', async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, '', '/blitz');
    render(<App />);

    expect(await screen.findByRole('heading', { name: 'Draft Blitz' }, { timeout: 5000 })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Combo Partners/i }));
    await user.click(screen.getByRole('button', { name: /Start Draft Blitz/i }));
    await user.click(screen.getByRole('group', { name: /Candidate heroes/i }).querySelectorAll('button')[0]);
    await user.click(screen.getByRole('button', { name: 'Finish' }));
    await user.click(screen.getByRole('button', { name: /Practice in Lab/i }));

    expect(await screen.findByRole('heading', { name: /Build both sides/i }, { timeout: 5000 })).toBeInTheDocument();
    const radiantTeam = document.querySelector('.team--radiant') as HTMLElement;
    expect(radiantTeam.querySelectorAll('.pick-hero')).toHaveLength(2);
  });
});

describe('App share-link messages', () => {
  it('reports an oversized share payload as unreadable and cleans the URL', async () => {
    window.history.replaceState(null, '', `/lab?d=${'x'.repeat(12_000)}`);
    render(<App />);
    expect(
      await screen.findByRole('heading', { name: /Build both sides/i }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(await screen.findByText(/could not be read/i)).toBeInTheDocument();
    expect(window.location.search).toBe('');
    expect(window.location.pathname).toBe('/lab');
  });

  it('does not claim a fresh draft when an invalid link meets a saved other-mode draft', async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        dataset: DATASET.id,
        patch: DATASET.gamePatch,
        core: exportDraftCore(captainsDraftWithBan('abaddon')),
      }),
    );
    window.history.replaceState(null, '', '/lab?d=not-a-payload');
    render(<App />);
    expect(
      await screen.findByRole('heading', { name: /Build both sides/i }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect((await screen.findAllByText(/saved Captains Mode draft is still on this device/i)).length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText(/Starting a fresh draft/i)).toBeNull();
  });
});
