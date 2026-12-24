import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HERO_BY_SLUG } from '../data/heroes';
import { createDraftState, executeCommand, type DraftState } from '../domain/draft';
import { ShareDialog } from './ShareDialog';

function draftWith(slug: string): DraftState {
  const hero = HERO_BY_SLUG.get(slug)!;
  const result = executeCommand(createDraftState('quick', 'radiant'), {
    type: 'pick',
    side: 'radiant',
    heroId: hero.id,
    slot: 0,
  });
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

describe('ShareDialog copy state', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('resets Copied when the link changes', async () => {
    const user = userEvent.setup();
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
    const notify = vi.fn();
    const { rerender } = render(
      <ShareDialog state={draftWith('abaddon')} onClose={vi.fn()} notify={notify} />,
    );
    await user.click(screen.getByRole('button', { name: 'Copy' }));
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument();

    rerender(<ShareDialog state={draftWith('axe')} onClose={vi.fn()} notify={notify} />);
    expect(screen.getByRole('button', { name: 'Copy' })).toBeInTheDocument();
  });

  it('ignores a clipboard completion that lands after unmount', async () => {
    const user = userEvent.setup();
    let resolveCopy: (() => void) | null = null;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: vi.fn(
          () =>
            new Promise<void>((resolve) => {
              resolveCopy = resolve;
            }),
        ),
      },
    });
    const notify = vi.fn();
    const { unmount } = render(
      <ShareDialog state={draftWith('abaddon')} onClose={vi.fn()} notify={notify} />,
    );
    await user.click(screen.getByRole('button', { name: 'Copy' }));
    unmount();
    await act(async () => {
      resolveCopy?.();
    });
    expect(notify).not.toHaveBeenCalled();
  });
});
