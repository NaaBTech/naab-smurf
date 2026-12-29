import { useCallback, useEffect, useRef, useState } from 'react';
import '../styles/pages.css';
import {
  BLITZ_CORRECT_BONUS_SEC,
  BLITZ_MAX_SECONDS,
  BLITZ_START_SECONDS,
  BLITZ_WRONG_PENALTY_SEC,
  blitzPointsForAnswer,
  blitzPoolSize,
  blitzStreakMultiplier,
  generateBlitzQuestion,
  nextClockSeconds,
  readBlitzBest,
  recordBlitzRun,
  type BlitzBestStats,
  type BlitzMode,
  type BlitzQuestion,
} from '../domain/blitz';
import { preferredPositionsFor } from '../domain/draft';
import type { Hero, LabSeed } from '../domain/types';
import { optionDigit } from '../lib/keyboard';
import { assetHref } from '../lib/router';
import { AbilityChips, AttributeBadge } from './Bits';
import { Icon } from './Icon';
import { SubpageFooter, SubpageHeader } from './SubpageChrome';

type Phase = 'setup' | 'playing' | 'summary';

interface AnsweredEntry {
  question: BlitzQuestion;
  chosenId: number;
  correct: boolean;
  points: number;
  timeDelta: number;
}

const MODE_CARDS: Array<{ id: BlitzMode; title: string; detail: string; icon: 'bolt' | 'sword' | 'users' }> = [
  {
    id: 'mixed',
    title: 'Mixed Challenge',
    detail: 'Alternates between curated counters, strong matchup reads, and allied combos.',
    icon: 'bolt',
  },
  {
    id: 'counters',
    title: 'Counter Picks',
    detail: 'Identify the hero whose spell kit or matchup record answers an enemy core.',
    icon: 'sword',
  },
  {
    id: 'combos',
    title: 'Combo Partners',
    detail: 'Spot the ally that completes a curated synergy or teamfight wombo.',
    icon: 'users',
  },
];

const START_PRESETS = [30, BLITZ_START_SECONDS, 60] as const;

export function BlitzPage({
  onHome,
  onOpenLab,
  onOpenMeta,
  onOpenBlitz,
  onOpenData,
}: {
  onHome: () => void;
  onOpenLab: (seed?: LabSeed) => void;
  onOpenMeta: () => void;
  onOpenBlitz: () => void;
  onOpenData: (event?: { currentTarget: HTMLElement }) => void;
}) {
  const [phase, setPhase] = useState<Phase>('setup');
  const [mode, setMode] = useState<BlitzMode>('mixed');
  const [startSeconds, setStartSeconds] = useState<number>(BLITZ_START_SECONDS);
  const [timeLeft, setTimeLeft] = useState<number>(BLITZ_START_SECONDS);
  const [question, setQuestion] = useState<BlitzQuestion | null>(null);
  const [chosenId, setChosenId] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [maxStreak, setMaxStreak] = useState(0);
  const [history, setHistory] = useState<AnsweredEntry[]>([]);
  const [best, setBest] = useState<BlitzBestStats>(() => readBlitzBest());
  const [newBest, setNewBest] = useState(false);

  const seenRef = useRef<Set<string>>(new Set());
  const finishedRef = useRef(false);
  // Wall-clock deadline for the current prompt (epoch ms). null while feedback
  // is showing (the clock is explicitly paused then) and between prompts.
  const deadlineRef = useRef<number | null>(null);
  const timeLeftRef = useRef(timeLeft);
  const feedbackRef = useRef<HTMLDivElement>(null);
  const promptRef = useRef<HTMLHeadingElement>(null);
  const summaryRef = useRef<HTMLHeadingElement>(null);
  const setupRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    timeLeftRef.current = timeLeft;
  }, [timeLeft]);

  // Answering disables the focused option; move focus to the feedback panel.
  useEffect(() => {
    if (chosenId !== null) {
      feedbackRef.current?.focus({ preventScroll: true });
    }
  }, [chosenId]);

  // Phase transitions unmount the focused control (Start, Next Prompt,
  // Finish); without a rescue focus drops to <body> and Tab restarts at the
  // skip link mid-run. Land on the new prompt / summary heading instead.
  useEffect(() => {
    if (phase === 'playing' && chosenId === null && question) {
      promptRef.current?.focus({ preventScroll: true });
    } else if (phase === 'summary') {
      summaryRef.current?.focus({ preventScroll: true });
    }
  }, [phase, chosenId, question]);

  const finishRun = useCallback(
    (finalScore: number, finalMaxStreak: number, entries: AnsweredEntry[]) => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      const correctCount = entries.filter((item) => item.correct).length;
      const accuracy = entries.length > 0 ? Math.round((correctCount / entries.length) * 100) : 0;
      const previousBest = readBlitzBest().bestScore;
      // Start -> Finish with no answers is not a run; don't record it.
      if (entries.length > 0) {
        setBest(recordBlitzRun(finalScore, finalMaxStreak, accuracy));
      }
      setNewBest(finalScore > 0 && finalScore > previousBest);
      setPhase('summary');
    },
    [],
  );

  const startRun = useCallback(() => {
    seenRef.current = new Set();
    finishedRef.current = false;
    deadlineRef.current = null;
    setScore(0);
    setStreak(0);
    setMaxStreak(0);
    setHistory([]);
    setChosenId(null);
    setNewBest(false);
    setTimeLeft(startSeconds);
    setQuestion(generateBlitzQuestion(mode, seenRef.current));
    setPhase('playing');
  }, [mode, startSeconds]);

  const handleAnswer = useCallback(
    (option: Hero) => {
      if (phase !== 'playing' || !question || chosenId !== null) return;
      // Answering after the wall-clock deadline (before the countdown tick
      // lands) must not score or revive the clock with the correct bonus.
      if (deadlineRef.current !== null && Date.now() >= deadlineRef.current) {
        deadlineRef.current = null;
        setTimeLeft(0);
        finishRun(score, maxStreak, history);
        return;
      }
      const correct = option.id === question.answer.id;
      const nextStreak = correct ? streak + 1 : 0;
      const nextMaxStreak = Math.max(maxStreak, nextStreak);
      const earned = correct ? blitzPointsForAnswer(nextStreak) : 0;
      const nextScore = score + earned;
      // Score against the wall-clock deadline, not the last painted second:
      // a throttled background tab must not refund thinking time.
      const remainingNow =
        deadlineRef.current !== null
          ? Math.max(0, Math.ceil((deadlineRef.current - Date.now()) / 1000))
          : timeLeft;
      deadlineRef.current = null;
      const nextTime = nextClockSeconds(remainingNow, correct);
      const timeDelta = nextTime - remainingNow;

      setChosenId(option.id);
      setStreak(nextStreak);
      setMaxStreak(nextMaxStreak);
      setScore(nextScore);
      setTimeLeft(nextTime);

      const entry: AnsweredEntry = {
        question,
        chosenId: option.id,
        correct,
        points: earned,
        timeDelta,
      };
      const updatedHistory = [...history, entry];
      setHistory(updatedHistory);
    },
    [phase, question, chosenId, streak, maxStreak, score, timeLeft, history, finishRun],
  );

  const advanceQuestion = useCallback(() => {
    if (phase !== 'playing' || chosenId === null) return;
    if (timeLeft <= 0) {
      finishRun(score, maxStreak, history);
      return;
    }
    setChosenId(null);
    setQuestion(generateBlitzQuestion(mode, seenRef.current));
  }, [phase, chosenId, timeLeft, finishRun, score, maxStreak, history, mode]);

  // Wall-clock countdown while waiting for an answer; the deadline is set
  // when a prompt opens and cleared while feedback pauses the clock, so
  // interval throttling in a background tab cannot stretch a run.
  useEffect(() => {
    if (phase !== 'playing' || chosenId !== null) return;
    if (deadlineRef.current === null) {
      deadlineRef.current = Date.now() + timeLeftRef.current * 1000;
    }
    const timer = window.setInterval(() => {
      const deadline = deadlineRef.current;
      if (deadline === null) return;
      // A modal (Data Notes) inerts the arena; the clock must not run —
      // or expire and finish the run — behind it.
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) {
        deadlineRef.current = deadline + 200;
        return;
      }
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setTimeLeft((curr) => (curr === remaining ? curr : remaining));
      if (remaining <= 0) window.clearInterval(timer);
    }, 200);
    return () => window.clearInterval(timer);
  }, [phase, chosenId]);

  // Finish automatically when the countdown expires while waiting for an answer.
  useEffect(() => {
    if (phase === 'playing' && timeLeft === 0 && chosenId === null && !finishedRef.current) {
      finishRun(score, maxStreak, history);
    }
  }, [phase, timeLeft, chosenId, finishRun, score, maxStreak, history]);

  // Keyboard shortcuts: 1-4 picks an option, Space/Enter advances (unless Finish button is focused).
  useEffect(() => {
    if (phase !== 'playing') return;
    const onKey = (event: KeyboardEvent) => {
      // Holding a key down must not answer/advance repeatedly and skip prompts.
      if (event.repeat) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      const target = event.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;

      const pickedDigit = optionDigit(event);
      if (chosenId === null && pickedDigit !== null && question) {
        const option = question.options[pickedDigit - 1];
        if (option) {
          event.preventDefault();
          handleAnswer(option);
        }
      } else if (chosenId !== null && (event.key === ' ' || event.code === 'Space' || event.key === 'Enter')) {
        if (target?.closest('a, button:not(:disabled)') && !target.closest('.blitz-feedback')) return;
        event.preventDefault();
        advanceQuestion();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, chosenId, question, handleAnswer, advanceQuestion]);

  const correctCount = history.filter((item) => item.correct).length;
  const accuracy = history.length > 0 ? Math.round((correctCount / history.length) * 100) : 0;
  const lastAnswer = history[history.length - 1] ?? null;
  const reviewedEntries = [...history].sort((a, b) => Number(a.correct) - Number(b.correct));

  const openEntryInLab = (entry: AnsweredEntry) => {
    if (entry.question.kind === 'counter') {
      onOpenLab({ allySlug: entry.question.answer.slug, enemySlug: entry.question.anchor.slug });
    } else {
      onOpenLab({ allySlug: entry.question.anchor.slug, partnerSlug: entry.question.answer.slug });
    }
  };

  return (
    <div className="subpage">
      <SubpageHeader
        activeRoute="blitz"
        onHome={onHome}
        onOpenLab={() => onOpenLab()}
        onOpenMeta={onOpenMeta}
        onOpenBlitz={onOpenBlitz}
        onOpenData={onOpenData}
      />

      <main className="subpage-main subpage-main--narrow" id="main" tabIndex={-1}>
        {phase === 'setup' ? (
          <section className="blitz-setup">
            <p className="eyebrow">
              <span className="eyebrow__line" />
              Time-Attack Draft Trainer
            </p>
            <h1 ref={setupRef} tabIndex={-1}>Draft Blitz</h1>
            <p className="subpage-intro__lead">
              Spot the right counter or combo partner under the clock. Every right call adds{' '}
              <strong>+{BLITZ_CORRECT_BONUS_SEC}s</strong> and builds your streak multiplier; every miss costs{' '}
              <strong>-{BLITZ_WRONG_PENALTY_SEC}s</strong> and reveals the underlying ability or matchup sample.
            </p>

            <div className="blitz-modes" role="group" aria-label="Quiz focus mode">
              {MODE_CARDS.map((card) => (
                <button
                  key={card.id}
                  type="button"
                  className={mode === card.id ? 'mode-card is-selected' : 'mode-card'}
                  aria-pressed={mode === card.id}
                  onClick={() => setMode(card.id)}
                >
                  <span className="mode-card__top">
                    <span className="mode-card__icon">
                      <Icon name={card.icon} size={18} />
                    </span>
                    <span className="mode-card__index">{blitzPoolSize(card.id)} prompts</span>
                  </span>
                  <strong>{card.title}</strong>
                  <p>{card.detail}</p>
                </button>
              ))}
            </div>

            <div className="blitz-config">
              <div>
                <span className="toolbar-label">Starting clock</span>
                <div className="position-pills" role="group" aria-label="Starting seconds">
                  {START_PRESETS.map((seconds) => (
                    <button
                      key={seconds}
                      type="button"
                      className={startSeconds === seconds ? 'is-active' : ''}
                      aria-pressed={startSeconds === seconds}
                      onClick={() => setStartSeconds(seconds)}
                    >
                      {seconds}s
                    </button>
                  ))}
                </div>
              </div>

              <div className="blitz-bests" role="group" aria-label="Personal bests on this device">
                <div>
                  <span>Best Score</span>
                  <strong>{best.bestScore.toLocaleString('en-US')}</strong>
                </div>
                <div>
                  <span>Best Streak</span>
                  <strong>{best.bestStreak}</strong>
                </div>
                <div>
                  <span>Best Accuracy</span>
                  <strong>{best.bestAccuracy}%</strong>
                </div>
              </div>
            </div>

            <div className="blitz-start-row">
              <button type="button" className="btn btn--primary btn--lg" onClick={startRun}>
                Start Draft Blitz
                <Icon name="arrowRight" size={17} />
              </button>
              <span className="muted blitz-shortcuts">
                Shortcuts: keys 1–4 pick · Space or Enter advances
              </span>
            </div>
          </section>
        ) : null}

        {phase === 'playing' && question ? (
          <section className="blitz-arena" aria-label="Active Draft Blitz round">
            <h1 className="sr-only">Draft Blitz</h1>
            <div className="blitz-hud">
              <div className={timeLeft <= 10 ? 'blitz-clock is-low' : 'blitz-clock'}>
                <Icon name="clock" size={16} />
                <strong>{timeLeft}s</strong>
                {lastAnswer && chosenId !== null ? (
                  <span className={lastAnswer.correct ? 'blitz-delta is-plus' : 'blitz-delta is-minus'}>
                    {lastAnswer.timeDelta >= 0 ? `+${lastAnswer.timeDelta}s` : `${lastAnswer.timeDelta}s`}
                  </span>
                ) : null}
              </div>

              <div className="blitz-hud__stats">
                <div>
                  <span>Score</span>
                  <strong>{score.toLocaleString('en-US')}</strong>
                </div>
                <div>
                  <span>Streak</span>
                  <strong>
                    {streak} {streak >= 3 ? `×${blitzStreakMultiplier(streak)}` : ''}
                  </strong>
                </div>
                <div>
                  <span>Accuracy</span>
                  <strong>{history.length ? `${accuracy}%` : '—'}</strong>
                </div>
              </div>

              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => finishRun(score, maxStreak, history)}
              >
                Finish
              </button>
            </div>

            <div className="blitz-timer-track" aria-hidden="true">
              <i style={{ width: `${Math.min(100, (timeLeft / BLITZ_MAX_SECONDS) * 100)}%` }} />
            </div>

            <div className="blitz-prompt">
              <span className={`blitz-kind blitz-kind--${question.kind}`}>
                <Icon name={question.kind === 'counter' ? 'sword' : 'users'} size={13} />
                {question.kind === 'counter' ? 'Counter Pick' : 'Combo Partner'}
              </span>
              <div className="blitz-anchor">
                <img
                  src={assetHref(question.anchor.portrait)}
                  alt=""
                  width="256"
                  height="144"
                />
                <div>
                  <h2 ref={promptRef} tabIndex={-1}>
                    {question.kind === 'counter'
                      ? `Answer enemy ${question.anchor.name}`
                      : `Combo with ${question.anchor.name}`}
                  </h2>
                  <p>
                    {question.kind === 'counter'
                      ? 'Select the strongest counter answer among these four heroes.'
                      : 'Select the hero that pairs best in a curated teamfight or spell combo.'}
                  </p>
                  <div className="blitz-anchor__meta">
                    <AttributeBadge attr={question.anchor.attr} compact />
                    <span>
                      Main{' '}
                      {preferredPositionsFor(question.anchor.id)
                        .slice(0, 2)
                        .map((pos) => `P${pos}`)
                        .join('/')}
                    </span>
                    <span>{question.anchor.attack}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="blitz-options" role="group" aria-label="Candidate heroes">
              {question.options.map((option, idx) => {
                const answered = chosenId !== null;
                const isAnswer = option.id === question.answer.id;
                const isChosen = option.id === chosenId;
                const classes = ['blitz-option'];
                if (answered && isAnswer) classes.push('is-correct');
                else if (answered && isChosen && !isAnswer) classes.push('is-wrong');
                else if (answered) classes.push('is-dim');

                return (
                  <button
                    key={option.id}
                    type="button"
                    className={classes.join(' ')}
                    disabled={answered}
                    onClick={() => handleAnswer(option)}
                  >
                    <kbd className="blitz-option__key">{idx + 1}</kbd>
                    <img
                      src={assetHref(option.portrait)}
                      alt=""
                      width="256"
                      height="144"
                    />
                    <div className="blitz-option__copy">
                      <strong>{option.name}</strong>
                      <span>
                        {preferredPositionsFor(option.id)
                          .slice(0, 2)
                          .map((pos) => `P${pos}`)
                          .join('/')}{' '}
                        · {option.attack}
                      </span>
                    </div>
                    {answered && isAnswer ? (
                      <span className="blitz-option__mark is-good">
                        <Icon name="check" size={14} />
                      </span>
                    ) : null}
                    {answered && isChosen && !isAnswer ? (
                      <span className="blitz-option__mark is-bad">
                        <Icon name="close" size={14} />
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>

            {chosenId !== null && lastAnswer ? (
              <div
                ref={feedbackRef}
                tabIndex={-1}
                className={lastAnswer.correct ? 'blitz-feedback is-correct' : 'blitz-feedback is-wrong'}
                role="status"
              >
                <div className="blitz-feedback__head">
                  <strong>
                    {lastAnswer.correct
                      ? `Correct · +${lastAnswer.points} pts · ${lastAnswer.timeDelta >= 0 ? `+${lastAnswer.timeDelta}` : lastAnswer.timeDelta}s`
                      : `Missed · ${question.answer.name} was the call · ${lastAnswer.timeDelta}s`}
                  </strong>
                  {question.ability ? (
                    <AbilityChips abilities={question.ability} heroSlugs={[question.anchor.slug, question.answer.slug]} />
                  ) : (
                    <span className={`evidence evidence--${question.evidenceKind}`}>
                      {question.evidenceKind === 'statistical' ? 'OpenDota sample' : 'Curated combo'}
                    </span>
                  )}
                </div>
                <p>
                  <b>{question.evidenceLabel}:</b> {question.detail}
                </p>
                <button type="button" className="btn btn--primary btn--sm" onClick={advanceQuestion}>
                  {timeLeft <= 0 ? 'See Results' : 'Next Prompt'}
                  <Icon name="arrowRight" size={14} />
                </button>
              </div>
            ) : null}
          </section>
        ) : null}

        {phase === 'summary' ? (
          <section className="blitz-summary" aria-label="Draft Blitz results">
            <div className="blitz-summary__head">
              <div>
                <p className="eyebrow">
                  <span className="eyebrow__line" />
                  Run Complete
                </p>
                <h1 ref={summaryRef} tabIndex={-1}>{score.toLocaleString('en-US')} points</h1>
                <p className="muted">
                  {correctCount} of {history.length} calls correct ({accuracy}% accuracy) · Best streak {maxStreak}
                </p>
              </div>
              {newBest ? <span className="category category--good">New Personal Best</span> : null}
            </div>

            <div className="blitz-summary__grid">
              <div className="data-stat">
                <span>Run Score</span>
                <strong>{score.toLocaleString('en-US')}</strong>
                <small>Record: {best.bestScore.toLocaleString('en-US')}</small>
              </div>
              <div className="data-stat">
                <span>Accuracy</span>
                <strong>{accuracy}%</strong>
                <small>{correctCount}/{history.length} calls</small>
              </div>
              <div className="data-stat">
                <span>Max Streak</span>
                <strong>{maxStreak}</strong>
                <small>Record: {best.bestStreak}</small>
              </div>
            </div>

            <div className="blitz-summary__actions">
              <button type="button" className="btn btn--primary btn--lg" onClick={startRun}>
                Play Again
                <Icon name="reset" size={16} />
              </button>
              <button
                type="button"
                className="btn btn--secondary btn--lg"
                onClick={() => {
                  setPhase('setup');
                  // This button unmounts with the summary; land on the setup heading.
                  window.requestAnimationFrame(() => setupRef.current?.focus({ preventScroll: true }));
                }}
              >
                Change Mode
              </button>
            </div>

            {reviewedEntries.length ? (
              <div className="blitz-review">
                <h2>Review calls</h2>
                <div className="blitz-review__list">
                  {reviewedEntries.map((entry, idx) => (
                    <div
                      key={`${entry.question.id}-${idx}`}
                      className={entry.correct ? 'review-row is-correct' : 'review-row is-wrong'}
                    >
                      <div className="review-row__heroes">
                        <img src={assetHref(entry.question.anchor.icon)} alt="" width="32" height="32" />
                        <span>{entry.question.kind === 'counter' ? 'vs' : '+'}</span>
                        <img src={assetHref(entry.question.answer.icon)} alt="" width="32" height="32" />
                        <div>
                          <strong>
                            {entry.question.answer.name} — {entry.question.evidenceLabel}
                          </strong>
                          {entry.question.ability ? <AbilityChips abilities={entry.question.ability} compact heroSlugs={[entry.question.anchor.slug, entry.question.answer.slug]} /> : null}
                          <p>{entry.question.detail}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn--secondary btn--sm"
                        onClick={() => openEntryInLab(entry)}
                      >
                        Practice in Lab
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </section>
        ) : null}
      </main>

      <SubpageFooter onHome={onHome} onOpenLab={() => onOpenLab()} onOpenData={onOpenData} />
    </div>
  );
}
