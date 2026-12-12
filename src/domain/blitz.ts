import { HEROES, HERO_BY_SLUG, matchupRecord } from '../data';
import {
  CURATED_COMBOS,
  CURATED_SYNERGIES,
  MECHANICAL_COUNTERS,
  SYNERGY_INDEX,
  pairKey,
} from '../data/mechanics';
import { matchupSample, mechanicalCountersFor, synergiesFor } from './analysis';
import type { Hero } from './types';

export type BlitzMode = 'mixed' | 'counters' | 'combos';

export const BLITZ_START_SECONDS = 45;
export const BLITZ_MAX_SECONDS = 90;
export const BLITZ_CORRECT_BONUS_SEC = 4;
export const BLITZ_WRONG_PENALTY_SEC = 5;
export const BLITZ_BASE_POINTS = 100;

const BLITZ_STORAGE_NAME = 'naab-smurf.blitz.v1';

export interface BlitzPromptTemplate {
  id: string;
  kind: 'counter' | 'combo';
  anchor: Hero;
  answer: Hero;
  ability?: string;
  evidenceLabel: string;
  detail: string;
  evidenceKind: 'curated' | 'statistical';
  forbiddenIds: Set<number>;
  candidatePool: Hero[];
}

export interface BlitzQuestion {
  id: string;
  kind: 'counter' | 'combo';
  anchor: Hero;
  answer: Hero;
  options: Hero[];
  ability?: string;
  evidenceLabel: string;
  detail: string;
  evidenceKind: 'curated' | 'statistical';
}

export interface BlitzBestStats {
  bestScore: number;
  bestStreak: number;
  bestAccuracy: number;
  roundsPlayed: number;
}

export function blitzStreakMultiplier(streak: number): number {
  if (streak >= 10) return 3;
  if (streak >= 6) return 2;
  if (streak >= 3) return 1.5;
  return 1;
}

export function blitzPointsForAnswer(streakAfterHit: number): number {
  return Math.round(BLITZ_BASE_POINTS * blitzStreakMultiplier(streakAfterHit));
}

export function nextClockSeconds(currentSeconds: number, correct: boolean): number {
  const current = Number.isFinite(currentSeconds)
    ? Math.min(Math.max(currentSeconds, 0), BLITZ_MAX_SECONDS)
    : 0;
  if (correct) {
    return Math.min(BLITZ_MAX_SECONDS, current + BLITZ_CORRECT_BONUS_SEC);
  }
  return Math.max(0, current - BLITZ_WRONG_PENALTY_SEC);
}

const COMBO_MEMBERS = new Map<string, Set<string>>();
for (const combo of CURATED_COMBOS) {
  for (const slug of combo.heroes) {
    if (!COMBO_MEMBERS.has(slug)) COMBO_MEMBERS.set(slug, new Set());
    const set = COMBO_MEMBERS.get(slug)!;
    for (const mate of combo.heroes) {
      if (mate !== slug) set.add(mate);
    }
  }
}

const COUNTER_SOURCES_BY_TARGET = new Map<string, Set<string>>();
for (const edge of MECHANICAL_COUNTERS) {
  if (!COUNTER_SOURCES_BY_TARGET.has(edge.to)) COUNTER_SOURCES_BY_TARGET.set(edge.to, new Set());
  COUNTER_SOURCES_BY_TARGET.get(edge.to)!.add(edge.from);
}

function buildCounterTemplates(): BlitzPromptTemplate[] {
  const templates: BlitzPromptTemplate[] = [];
  const coveredPairs = new Set<string>();

  for (const edge of MECHANICAL_COUNTERS) {
    const answer = HERO_BY_SLUG.get(edge.from);
    const anchor = HERO_BY_SLUG.get(edge.to);
    if (!answer || !anchor || answer.id === anchor.id) continue;
    coveredPairs.add(`${answer.id}:${anchor.id}`);

    const knownCounters = COUNTER_SOURCES_BY_TARGET.get(anchor.slug) ?? new Set<string>();
    const forbiddenIds = new Set<number>([anchor.id, answer.id]);
    for (const slug of knownCounters) {
      const h = HERO_BY_SLUG.get(slug);
      if (h) forbiddenIds.add(h.id);
    }

    const candidatePool = HEROES.filter((hero) => {
      if (forbiddenIds.has(hero.id)) return false;
      const rec = matchupRecord(hero.id, anchor.id);
      // Distractor evidence floors (both kinds): a hero with >=50 games at or
      // above the floor could be defended as a correct answer, so it is
      // excluded. Mechanical questions use 0.505 (the curated answer often
      // has a modest sample record, so only clearly favourable samples are
      // ambiguous); statistical questions use the stricter 0.495 below
      // because their answer is itself defined by a >=55% sample. Sub-50-game
      // samples are unverified evidence and never disqualify a distractor.
      if (rec && rec.games >= 50 && rec.wins / rec.games >= 0.505) return false;
      // A distractor the analysis engine itself models as a mechanical counter
      // to the anchor would be a defensible correct answer; never offer one.
      if (mechanicalCountersFor(hero, [anchor]).length > 0) return false;
      return true;
    });
    if (candidatePool.length < 3) continue;

    templates.push({
      id: `counter-mech-${edge.from}-${edge.to}`,
      kind: 'counter',
      anchor,
      answer,
      ability: edge.ability,
      evidenceLabel: edge.label,
      detail: edge.detail,
      evidenceKind: 'curated',
      forbiddenIds,
      candidatePool,
    });
  }

  // Add top verified statistical matchups (>= 350 games, clear >= 5% edge)
  // that are not already covered by curated mechanical counters.
  const statCandidates: Array<{
    anchor: Hero;
    answer: Hero;
    games: number;
    rate: number;
    edge: number;
  }> = [];

  for (const anchor of HEROES) {
    const knownCounters = COUNTER_SOURCES_BY_TARGET.get(anchor.slug) ?? new Set<string>();
    let bestOpp: { hero: Hero; games: number; rate: number; edge: number } | null = null;
    for (const candidate of HEROES) {
      if (candidate.id === anchor.id) continue;
      if (coveredPairs.has(`${candidate.id}:${anchor.id}`)) continue;
      if (knownCounters.has(candidate.slug)) continue;
      const sample = matchupSample(candidate.id, anchor.id);
      if (!sample || sample.games < 350 || sample.rate < 0.55) continue;
      if (!bestOpp || sample.delta > bestOpp.edge) {
        bestOpp = { hero: candidate, games: sample.games, rate: sample.rate, edge: sample.delta };
      }
    }
    if (bestOpp) {
      statCandidates.push({
        anchor,
        answer: bestOpp.hero,
        games: bestOpp.games,
        rate: bestOpp.rate,
        edge: bestOpp.edge,
      });
    }
  }

  statCandidates
    .sort((a, b) => b.edge - a.edge)
    .slice(0, 32)
    .forEach((item) => {
      const knownCounters = COUNTER_SOURCES_BY_TARGET.get(item.anchor.slug) ?? new Set<string>();
      const forbiddenIds = new Set<number>([item.anchor.id, item.answer.id]);
      for (const slug of knownCounters) {
        const h = HERO_BY_SLUG.get(slug);
        if (h) forbiddenIds.add(h.id);
      }
      const candidatePool = HEROES.filter((hero) => {
        if (forbiddenIds.has(hero.id)) return false;
        const rec = matchupRecord(hero.id, item.anchor.id);
        // Stricter floor than mechanical questions (see buildCounterTemplates).
        if (rec && rec.games >= 50 && rec.wins / rec.games >= 0.495) return false;
        if (mechanicalCountersFor(hero, [item.anchor]).length > 0) return false;
        return true;
      });
      if (candidatePool.length < 3) return;
      const pct = (item.rate * 100).toFixed(1);
      templates.push({
        id: `counter-stat-${item.answer.slug}-${item.anchor.slug}`,
        kind: 'counter',
        anchor: item.anchor,
        answer: item.answer,
        evidenceLabel: `${pct}% win rate across ${item.games.toLocaleString('en-US')} games`,
        detail: `${item.answer.name} holds a ${pct}% rolling sample win rate into ${item.anchor.name} across ${item.games.toLocaleString('en-US')} OpenDota matches.`,
        evidenceKind: 'statistical',
        forbiddenIds,
        candidatePool,
      });
    });

  return templates;
}

function buildComboTemplates(): BlitzPromptTemplate[] {
  const templates: BlitzPromptTemplate[] = [];
  const seenDirected = new Set<string>();

  const registerPair = (
    anchorSlug: string,
    partnerSlug: string,
    ability: string,
    label: string,
    detail: string,
  ) => {
    const anchor = HERO_BY_SLUG.get(anchorSlug);
    const answer = HERO_BY_SLUG.get(partnerSlug);
    if (!anchor || !answer || anchor.id === answer.id) return;
    const key = `${anchor.id}:${answer.id}`;
    if (seenDirected.has(key)) return;
    seenDirected.add(key);

    const comboPeers = COMBO_MEMBERS.get(anchor.slug) ?? new Set<string>();
    const forbiddenIds = new Set<number>([anchor.id, answer.id]);
    for (const h of HEROES) {
      if (h.id === anchor.id) continue;
      if (SYNERGY_INDEX.has(pairKey(anchor.slug, h.slug)) || comboPeers.has(h.slug)) {
        forbiddenIds.add(h.id);
      }
    }

    // Exclude partners the analysis engine models as synergistic with the
    // anchor so no distractor is a defensible second correct answer.
    const candidatePool = HEROES.filter(
      (hero) => !forbiddenIds.has(hero.id) && synergiesFor(hero, [anchor]).length === 0,
    );
    if (candidatePool.length < 3) return;

    templates.push({
      id: `combo-${anchor.slug}-${answer.slug}`,
      kind: 'combo',
      anchor,
      answer,
      ability,
      evidenceLabel: label,
      detail,
      evidenceKind: 'curated',
      forbiddenIds,
      candidatePool,
    });
  };

  for (const pair of CURATED_SYNERGIES) {
    registerPair(pair.a, pair.b, pair.ability, pair.label, pair.detail);
    registerPair(pair.b, pair.a, pair.ability, pair.label, pair.detail);
  }

  for (const combo of CURATED_COMBOS) {
    const ability = combo.abilities.join(' · ');
    for (let i = 0; i < combo.heroes.length; i += 1) {
      for (let j = 0; j < combo.heroes.length; j += 1) {
        if (i === j) continue;
        registerPair(combo.heroes[i], combo.heroes[j], ability, combo.name, combo.detail);
      }
    }
  }

  return templates;
}

const COUNTER_TEMPLATES = buildCounterTemplates();
const COMBO_TEMPLATES = buildComboTemplates();

export function blitzPoolSize(mode: BlitzMode): number {
  if (mode === 'counters') return COUNTER_TEMPLATES.length;
  if (mode === 'combos') return COMBO_TEMPLATES.length;
  return COUNTER_TEMPLATES.length + COMBO_TEMPLATES.length;
}

function shuffleWith<T>(items: T[], rng: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function generateBlitzQuestion(
  mode: BlitzMode,
  seenIds: Set<string>,
  rngInput: () => number = Math.random,
): BlitzQuestion {
  // Normalize the RNG contract to [0, 1): an injected RNG returning 1 or NaN
  // must not index out of bounds or inject undefined options.
  const rng = () => {
    const value = Number(rngInput());
    if (!Number.isFinite(value)) return 0;
    return Math.min(Math.max(value, 0), 1 - Number.EPSILON);
  };
  const templates =
    mode === 'counters'
      ? COUNTER_TEMPLATES
      : mode === 'combos'
        ? COMBO_TEMPLATES
        : [...COUNTER_TEMPLATES, ...COMBO_TEMPLATES];
  if (templates.length === 0) {
    throw new Error(`Draft Blitz has no ${mode} questions in the shipped dataset.`);
  }

  let fresh = templates.filter((item) => !seenIds.has(item.id));
  if (fresh.length === 0) {
    seenIds.clear();
    fresh = templates;
  }

  const picked = fresh[Math.floor(rng() * fresh.length)] ?? templates[0];
  seenIds.add(picked.id);

  // Sample 3 unique distractors from the curated non-matching pool.
  const distractors: Hero[] = [];
  const usedIds = new Set<number>([picked.answer.id]);
  const pool = picked.candidatePool;
  let attempts = 0;
  while (distractors.length < 3 && attempts < 60 && pool.length >= 3) {
    attempts += 1;
    const candidate = pool[Math.floor(rng() * pool.length)];
    if (!candidate || usedIds.has(candidate.id)) continue;
    usedIds.add(candidate.id);
    distractors.push(candidate);
  }
  if (distractors.length < 3) {
    for (const candidate of pool) {
      if (distractors.length >= 3) break;
      if (!usedIds.has(candidate.id)) {
        usedIds.add(candidate.id);
        distractors.push(candidate);
      }
    }
  }

  return {
    id: picked.id,
    kind: picked.kind,
    anchor: picked.anchor,
    answer: picked.answer,
    options: shuffleWith([picked.answer, ...distractors], rng),
    ability: picked.ability,
    evidenceLabel: picked.evidenceLabel,
    detail: picked.detail,
    evidenceKind: picked.evidenceKind,
  };
}

export function readBlitzBest(): BlitzBestStats {
  const empty: BlitzBestStats = {
    bestScore: 0,
    bestStreak: 0,
    bestAccuracy: 0,
    roundsPlayed: 0,
  };
  try {
    if (typeof localStorage === 'undefined') return empty;
    const raw = localStorage.getItem(BLITZ_STORAGE_NAME);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<BlitzBestStats>;
    return {
      bestScore:
        typeof parsed.bestScore === 'number' && Number.isFinite(parsed.bestScore) && parsed.bestScore >= 0
          ? Math.round(parsed.bestScore)
          : 0,
      bestStreak:
        typeof parsed.bestStreak === 'number' && Number.isFinite(parsed.bestStreak) && parsed.bestStreak >= 0
          ? Math.round(parsed.bestStreak)
          : 0,
      bestAccuracy:
        typeof parsed.bestAccuracy === 'number' &&
        Number.isFinite(parsed.bestAccuracy) &&
        parsed.bestAccuracy >= 0 &&
        parsed.bestAccuracy <= 100
          ? Math.round(parsed.bestAccuracy)
          : 0,
      roundsPlayed:
        typeof parsed.roundsPlayed === 'number' &&
        Number.isFinite(parsed.roundsPlayed) &&
        parsed.roundsPlayed >= 0
          ? Math.round(parsed.roundsPlayed)
          : 0,
    };
  } catch {
    return empty;
  }
}

export function recordBlitzRun(score: number, maxStreak: number, accuracy: number): BlitzBestStats {
  const prev = readBlitzBest();
  const safeScore = Number.isFinite(score) ? Math.max(0, Math.round(score)) : 0;
  const safeStreak = Number.isFinite(maxStreak) ? Math.max(0, Math.round(maxStreak)) : 0;
  const safeAccuracy = Number.isFinite(accuracy) ? Math.min(100, Math.max(0, Math.round(accuracy))) : 0;
  const next: BlitzBestStats = {
    bestScore: Math.max(prev.bestScore, safeScore),
    bestStreak: Math.max(prev.bestStreak, safeStreak),
    bestAccuracy: Math.max(prev.bestAccuracy, safeAccuracy),
    roundsPlayed: prev.roundsPlayed + 1,
  };
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(BLITZ_STORAGE_NAME, JSON.stringify(next));
    }
  } catch {
    // Ignore storage errors in restricted environments.
  }
  return next;
}
