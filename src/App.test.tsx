import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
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

    await user.click(screen.getAllByRole('button', { name: /Open Draft Lab/i })[0]);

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
});
