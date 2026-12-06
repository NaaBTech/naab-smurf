import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BLITZ_START_SECONDS, BLITZ_CORRECT_BONUS_SEC, BLITZ_WRONG_PENALTY_SEC } from '../domain/blitz';
import { BlitzPage } from './BlitzPage';

describe('BlitzPage', () => {
  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  it('plays through a prompt with keyboard/click, reveals evidence, updates clock, and finishes cleanly', async () => {
    const user = userEvent.setup();
    const onOpenLab = vi.fn();

    render(
      <BlitzPage
        onHome={vi.fn()}
        onOpenLab={onOpenLab}
        onOpenMeta={vi.fn()}
        onOpenBlitz={vi.fn()}
        onOpenData={vi.fn()}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Draft Blitz' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Start Draft Blitz/i }));

    expect(screen.getByRole('region', { name: /Active Draft Blitz round/i })).toBeInTheDocument();
    expect(screen.getByText(`${BLITZ_START_SECONDS}s`)).toBeInTheDocument();

    const optionsGroup = screen.getByRole('group', { name: /Candidate heroes/i });
    const buttons = within(optionsGroup).getAllByRole('button');
    expect(buttons).toHaveLength(4);

    await user.click(buttons[0]);

    const status = screen.getByRole('status');
    const wasCorrect = status.textContent?.includes('Correct');
    const expectedSeconds = wasCorrect
      ? BLITZ_START_SECONDS + BLITZ_CORRECT_BONUS_SEC
      : BLITZ_START_SECONDS - BLITZ_WRONG_PENALTY_SEC;
    expect(screen.getByText(`${expectedSeconds}s`)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Next Prompt/i }));
    await user.click(screen.getByRole('button', { name: 'Finish' }));

    expect(screen.getByRole('region', { name: /Draft Blitz results/i })).toBeInTheDocument();
    const practiceBtns = screen.getAllByRole('button', { name: /Practice in Lab/i });
    await user.click(practiceBtns[0]);
    expect(onOpenLab).toHaveBeenCalledTimes(1);
    expect(onOpenLab.mock.calls[0][0]).toHaveProperty('allySlug');
  });

  it('counts down and automatically ends the run at zero seconds', () => {
    vi.useFakeTimers();
    render(
      <BlitzPage
        onHome={vi.fn()}
        onOpenLab={vi.fn()}
        onOpenMeta={vi.fn()}
        onOpenBlitz={vi.fn()}
        onOpenData={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: '30s' }));
    fireEvent.click(screen.getByRole('button', { name: /Start Draft Blitz/i }));
    expect(screen.getByText('30s')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(30_000);
    });

    expect(screen.getByRole('region', { name: /Draft Blitz results/i })).toBeInTheDocument();
    expect(screen.getByText('0 points')).toBeInTheDocument();
  });

  it('does not hijack Enter or Space on enabled buttons outside feedback after answering', async () => {
    const user = userEvent.setup();
    const onOpenLab = vi.fn();
    render(
      <BlitzPage
        onHome={vi.fn()}
        onOpenLab={onOpenLab}
        onOpenMeta={vi.fn()}
        onOpenBlitz={vi.fn()}
        onOpenData={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: /Start Draft Blitz/i }));
    const buttons = within(screen.getByRole('group', { name: /Candidate heroes/i })).getAllByRole('button');
    await user.click(buttons[0]);
    expect(screen.getByRole('status')).toBeInTheDocument();

    const nav = screen.getByRole('navigation', { name: /Draft tools/i });
    const labNavBtn = within(nav).getByRole('button', { name: 'Draft Lab' });
    labNavBtn.focus();
    fireEvent.keyDown(labNavBtn, { key: 'Enter' });
    expect(screen.getByRole('button', { name: /Next Prompt/i })).toBeInTheDocument();

    fireEvent.keyDown(document.body, { key: ' ', code: 'Space' });
    expect(screen.queryByRole('status')).toBeNull();
  });
});
