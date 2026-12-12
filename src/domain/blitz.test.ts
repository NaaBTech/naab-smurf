import { afterEach, describe, expect, it } from 'vitest';
import {
  BLITZ_CORRECT_BONUS_SEC,
  BLITZ_MAX_SECONDS,
  BLITZ_START_SECONDS,
  BLITZ_WRONG_PENALTY_SEC,
  blitzPointsForAnswer,
  blitzPoolSize,
  generateBlitzQuestion,
  nextClockSeconds,
  readBlitzBest,
  recordBlitzRun,
} from './blitz';
import { mechanicalCountersFor, synergiesFor } from './analysis';
import { matchupRecord } from '../data';

describe('Draft Blitz engine', () => {
  afterEach(() => {
    localStorage.clear();
  });

  it('builds deep, non-trivial curated pools for counters, combos, and mixed runs', () => {
    expect(blitzPoolSize('counters')).toBeGreaterThanOrEqual(50);
    expect(blitzPoolSize('combos')).toBeGreaterThanOrEqual(40);
    expect(blitzPoolSize('mixed')).toBe(blitzPoolSize('counters') + blitzPoolSize('combos'));
  });

  it('produces four unique options including the verified answer across both counters and combos pools', () => {
    for (const [mode, expectedKind] of [
      ['counters', 'counter'],
      ['combos', 'combo'],
    ] as const) {
      const seen = new Set<string>();
      const pool = blitzPoolSize(mode);
      for (let i = 0; i < pool; i += 1) {
        const q = generateBlitzQuestion(mode, seen);
        expect(q.kind).toBe(expectedKind);
        expect(q.options).toHaveLength(4);
        const ids = q.options.map((hero) => hero.id);
        expect(new Set(ids).size).toBe(4);
        expect(ids).toContain(q.answer.id);
        expect(ids).not.toContain(q.anchor.id);
        expect(q.evidenceLabel.length).toBeGreaterThan(0);
        expect(q.detail.length).toBeGreaterThan(0);
      }
      expect(seen.size).toBe(pool);
      // Once exhausted, the cycle resets cleanly instead of throwing.
      const wrapped = generateBlitzQuestion(mode, seen);
      expect(wrapped.options).toHaveLength(4);
      expect(seen.size).toBe(1);
    }
  });

  it('never offers a distractor the engine itself rates as a correct answer', () => {
    for (const mode of ['counters', 'combos'] as const) {
      const seen = new Set<string>();
      for (let i = 0; i < blitzPoolSize(mode); i += 1) {
        const question = generateBlitzQuestion(mode, seen);
        for (const distractor of question.options.filter((option) => option.id !== question.answer.id)) {
          if (question.kind === 'counter') {
            expect(mechanicalCountersFor(distractor, [question.anchor])).toHaveLength(0);
            // Statistical defensibility floors by evidence kind: a distractor
            // with >=50 games at/above the floor could be argued correct.
            const rec = matchupRecord(distractor.id, question.anchor.id);
            if (rec && rec.games >= 50) {
              const floor = question.evidenceKind === 'statistical' ? 0.495 : 0.505;
              expect(rec.wins / rec.games).toBeLessThan(floor);
            }
          } else {
            expect(synergiesFor(distractor, [question.anchor])).toHaveLength(0);
          }
        }
      }
    }
  });

  it('survives hostile RNG outputs without undefined options', () => {
    for (const rng of [() => 1, () => Number.NaN, () => -5, () => 0.999999, () => 0]) {
      const question = generateBlitzQuestion('counters', new Set(), rng);
      expect(question.options).toHaveLength(4);
      expect(question.options.every((option) => option && Number.isInteger(option.id))).toBe(true);
      expect(new Set(question.options.map((option) => option.id)).size).toBe(4);
    }
  });

  it('applies bounded timer deltas and streak multipliers', () => {
    expect(nextClockSeconds(BLITZ_START_SECONDS, true)).toBe(BLITZ_START_SECONDS + BLITZ_CORRECT_BONUS_SEC);
    expect(nextClockSeconds(BLITZ_MAX_SECONDS - 1, true)).toBe(BLITZ_MAX_SECONDS);
    expect(nextClockSeconds(20, false)).toBe(20 - BLITZ_WRONG_PENALTY_SEC);
    expect(nextClockSeconds(2, false)).toBe(0);
    expect(nextClockSeconds(100, true)).toBe(BLITZ_MAX_SECONDS);
    expect(nextClockSeconds(100, false)).toBe(BLITZ_MAX_SECONDS - BLITZ_WRONG_PENALTY_SEC);
    expect(nextClockSeconds(Number.NaN, true)).toBe(BLITZ_CORRECT_BONUS_SEC);
    expect(nextClockSeconds(Number.NaN, false)).toBe(0);

    expect(blitzPointsForAnswer(1)).toBe(100);
    expect(blitzPointsForAnswer(3)).toBe(150);
    expect(blitzPointsForAnswer(6)).toBe(200);
    expect(blitzPointsForAnswer(10)).toBe(300);
  });

  it('persists local personal bests monotonically and ignores non-finite values', () => {
    expect(readBlitzBest()).toEqual({ bestScore: 0, bestStreak: 0, bestAccuracy: 0, roundsPlayed: 0 });
    recordBlitzRun(850, 5, 78);
    expect(readBlitzBest()).toEqual({ bestScore: 850, bestStreak: 5, bestAccuracy: 78, roundsPlayed: 1 });
    recordBlitzRun(400, 7, 60);
    expect(readBlitzBest()).toEqual({ bestScore: 850, bestStreak: 7, bestAccuracy: 78, roundsPlayed: 2 });

    localStorage.setItem(
      'naab-smurf.blitz.v1',
      JSON.stringify({ bestScore: -10, bestStreak: 3.4, bestAccuracy: 250, roundsPlayed: 'bad' }),
    );
    expect(readBlitzBest()).toEqual({ bestScore: 0, bestStreak: 3, bestAccuracy: 0, roundsPlayed: 0 });
  });
});
