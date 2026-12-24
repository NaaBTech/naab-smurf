import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BLITZ_START_SECONDS, BLITZ_CORRECT_BONUS_SEC, BLITZ_WRONG_PENALTY_SEC } from '../domain/blitz';
import { BlitzPage } from './BlitzPage';

describe('BlitzPage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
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

  it('moves focus to the prompt on start/advance and to the summary on finish', async () => {
    const user = userEvent.setup();
    render(
      <BlitzPage
        onHome={vi.fn()}
        onOpenLab={vi.fn()}
        onOpenMeta={vi.fn()}
        onOpenBlitz={vi.fn()}
        onOpenData={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: /Start Draft Blitz/i }));
    const promptHeading = screen.getByRole('heading', { name: /Answer enemy|Combo with/i });
    expect(promptHeading).toHaveFocus();

    const buttons = within(screen.getByRole('group', { name: /Candidate heroes/i })).getAllByRole('button');
    await user.click(buttons[0]);
    await user.click(screen.getByRole('button', { name: /Next Prompt/i }));
    expect(screen.getByRole('heading', { name: /Answer enemy|Combo with/i })).toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'Finish' }));
    expect(screen.getByRole('heading', { name: /points/i })).toHaveFocus();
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
    const labNavBtn = within(nav).getByRole('link', { name: 'Draft Lab' });
    labNavBtn.focus();
    fireEvent.keyDown(labNavBtn, { key: 'Enter' });
    expect(screen.getByRole('button', { name: /Next Prompt/i })).toBeInTheDocument();

    fireEvent.keyDown(document.body, { key: ' ', code: 'Space' });
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('shows feedback and See Results when a wrong answer drains the remaining clock to zero', () => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0);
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

    fireEvent.click(screen.getByRole('button', { name: /Combo Partners/i }));
    fireEvent.click(screen.getByRole('button', { name: '30s' }));
    fireEvent.click(screen.getByRole('button', { name: /Start Draft Blitz/i }));

    // Advance down to 3 seconds remaining, then trigger a wrong answer (-5s => 0s).
    act(() => {
      vi.advanceTimersByTime(27_000);
    });
    expect(screen.getByText('3s')).toBeInTheDocument();

    // With Math.random() === 0, Fisher-Yates places the correct answer at index 3, so index 0 is guaranteed wrong.
    const buttons = within(screen.getByRole('group', { name: /Candidate heroes/i })).getAllByRole('button');
    fireEvent.click(buttons[0]);

    expect(screen.getByText('0s')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/Missed/i);
    const seeResultsBtn = screen.getByRole('button', { name: /See Results/i });
    expect(seeResultsBtn).toBeInTheDocument();

    fireEvent.click(seeResultsBtn);
    expect(screen.getByRole('region', { name: /Draft Blitz results/i })).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: /Practice in Lab/i })[0]);
    expect(onOpenLab).toHaveBeenCalledWith(
      expect.objectContaining({
        allySlug: expect.any(String),
        partnerSlug: expect.any(String),
      }),
    );
  });
});

describe('BlitzPage deadline guard', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    localStorage.clear();
  });

  it('finishes without scoring when an answer lands after the deadline', () => {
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
    // Jump the wall clock past the deadline without firing the countdown
    // interval, then answer: no points, no +4s revival, run is over.
    vi.setSystemTime(Date.now() + 31_000);
    const buttons = within(screen.getByRole('group', { name: /Candidate heroes/i })).getAllByRole('button');
    fireEvent.click(buttons[0]);
    expect(screen.getByRole('region', { name: /Draft Blitz results/i })).toBeInTheDocument();
    expect(screen.getByText('0 points')).toBeInTheDocument();
    expect(screen.queryByRole('status')).toBeNull();
  });
});
