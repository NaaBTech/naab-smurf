import {
  DATASET,
  HEROES,
  HERO_BY_ID,
  TOTAL_PUB_PICKS,
  heroMeta,
  heroProfile,
  matchupRecord,
} from '../data';
import {
  CURATED_COMBOS,
  FRICTION_INDEX,
  MECHANICAL_COUNTERS,
  SYNERGY_INDEX,
  pairKey,
} from '../data/mechanics';
import {
  getTeamPicks,
  openPositions,
  preferredPositionsFor,
  unavailableHeroIds,
  type DraftState,
} from './draft';
import { POSITIONS, POSITION_LABELS, isPosition } from './rules';
import type {
  AntiSynergyFinding,
  BanRecommendation,
  Capability,
  CompositionScore,
  Confidence,
  CounterEvidence,
  DraftAdvantage,
  Hero,
  HeroRecommendation,
  LaneOutlook,
  Position,
  RecommendationReason,
  Side,
  SynergyEvidence,
  TeamAnalysis,
  TeamComposition,
  Vulnerability,
} from './types';

export type RankBracket = 'all' | 'herald-guardian' | 'crusader-archon' | 'legend-ancient' | 'divine-immortal';

export interface AnalysisContext {
  rank: RankBracket;
  patch: string;
}

export const DEFAULT_CONTEXT: AnalysisContext = { rank: 'all', patch: DATASET.gamePatch };

export const RANK_OPTIONS: Array<{ id: RankBracket; label: string; note: string }> = [
  { id: 'all', label: 'All ranks', note: 'The shipped dataset is an all-rank sample.' },
  { id: 'herald-guardian', label: 'Herald–Guardian', note: 'Bracket-specific matchup data is not present in this dataset.' },
  { id: 'crusader-archon', label: 'Crusader–Archon', note: 'Bracket-specific matchup data is not present in this dataset.' },
  { id: 'legend-ancient', label: 'Legend–Ancient', note: 'Bracket-specific matchup data is not present in this dataset.' },
  { id: 'divine-immortal', label: 'Divine–Immortal', note: 'Bracket-specific matchup data is not present in this dataset.' },
];

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const round1 = (value: number) => Math.round(value * 10) / 10;

export interface MatchupSample {
  games: number;
  wins: number;
  rate: number;
  smoothed: number;
  delta: number;
  low: number;
  high: number;
  confidence: Confidence;
}

function wilson(wins: number, games: number, z = 1.96): [number, number] {
  if (games <= 0) return [0, 1];
  const p = wins / games;
  const denom = 1 + (z * z) / games;
  const centre = (p + (z * z) / (2 * games)) / denom;
  const margin = (z * Math.sqrt((p * (1 - p) + (z * z) / (4 * games)) / games)) / denom;
  return [clamp(centre - margin, 0, 1), clamp(centre + margin, 0, 1)];
}

export function matchupSample(heroId: number, opponentId: number): MatchupSample | null {
  const record = matchupRecord(heroId, opponentId);
  if (!record || record.games < 5) return null;
  // Defensive sanity: a corrupt record (wins > games, non-finite) would make
  // the Wilson radicand negative and poison every downstream percentage.
  if (
    !Number.isFinite(record.wins) ||
    !Number.isFinite(record.games) ||
    record.wins < 0 ||
    record.wins > record.games
  ) {
    return null;
  }
  // Empirical-Bayes style shrinkage toward an even matchup. This is a
  // deliberately conservative prior because OpenDota's pairwise window is
  // small and the provider does not publish its exact sampling window.
  const priorGames = 80;
  const smoothed = (record.wins + priorGames * 0.5) / (record.games + priorGames);
  const [low, high] = wilson(record.wins, record.games);
  const confidence: Confidence =
    record.games >= 300 ? 'strong' : record.games >= 100 ? 'moderate' : record.games >= 30 ? 'limited' : 'insufficient';
  return {
    games: record.games,
    wins: record.wins,
    rate: record.wins / record.games,
    smoothed,
    delta: smoothed - 0.5,
    low,
    high,
    confidence,
  };
}

const CONFIDENCE_WEIGHT: Record<Confidence, number> = {
  strong: 1,
  moderate: 0.8,
  limited: 0.5,
  insufficient: 0.25,
};

const CONFIDENCE_ORDER: Confidence[] = ['insufficient', 'limited', 'moderate', 'strong'];

export function downgradeConfidence(confidence: Confidence, steps = 1): Confidence {
  const index = CONFIDENCE_ORDER.indexOf(confidence);
  if (index < 0) return 'insufficient';
  // +Infinity steps downgrade all the way; NaN/-Infinity are not a downgrade
  // request, so they leave the band unchanged (like negative steps).
  const safeSteps =
    steps === Number.POSITIVE_INFINITY
      ? CONFIDENCE_ORDER.length
      : Number.isFinite(steps)
        ? Math.max(0, Math.floor(steps))
        : 0;
  return CONFIDENCE_ORDER[clamp(index - safeSteps, 0, CONFIDENCE_ORDER.length - 1)];
}

/**
 * Clamp a caller-supplied list limit: negative/NaN/-Infinity must mean
 * "none", not slice-from-end; +Infinity means unbounded (every call site
 * only feeds the result to slice(), which clamps to the list length).
 */
function safeLimit(limit: number | undefined, fallback: number): number {
  if (limit === undefined) return fallback;
  if (limit === Number.POSITIVE_INFINITY) return Number.MAX_SAFE_INTEGER;
  if (!Number.isFinite(limit)) return 0;
  return Math.max(0, Math.floor(limit));
}

function traitFor(hero: Hero, key: Capability) {
  const profile = heroProfile(hero);
  return profile.traits
    .filter((trait) => trait.key === key)
    .sort((a, b) => b.strength - a.strength)[0];
}

/**
 * Strongest trait for a key that actually names its ability. Rules that cite
 * an ability must use this: the strongest trait overall may be unnamed while
 * a weaker named trait exists, and picking the unnamed one would silently
 * drop the rule.
 */
function traitForNamed(hero: Hero, key: Capability) {
  const profile = heroProfile(hero);
  return profile.traits
    .filter((trait) => trait.key === key && trait.ability)
    .sort((a, b) => b.strength - a.strength)[0];
}

function hasVulnerability(hero: Hero, vulnerability: Vulnerability): boolean {
  return heroProfile(hero).vulnerabilities.includes(vulnerability);
}

const RULE_COUNTERS: Array<{
  trait: Capability;
  vulnerability: Vulnerability;
  strength: 1 | 2 | 3;
  verb: (ability: string, enemy: string) => string;
}> = [
  { trait: 'silence', vulnerability: 'spellReliant', strength: 2, verb: (ability, enemy) => `${ability} silences ${enemy}, whose plan depends on casting.` },
  { trait: 'break', vulnerability: 'passiveReliant', strength: 3, verb: (ability, enemy) => `${ability} applies Break, disabling ${enemy}'s passive-dependent defense.` },
  { trait: 'antiHeal', vulnerability: 'healReliant', strength: 3, verb: (ability, enemy) => `${ability} denies healing against ${enemy}'s sustain pattern.` },
  { trait: 'manaBurn', vulnerability: 'manaReliant', strength: 2, verb: (ability, enemy) => `${ability} attacks the mana pool ${enemy} needs to function.` },
  { trait: 'detection', vulnerability: 'invisReliant', strength: 3, verb: (ability, enemy) => `${ability} exposes ${enemy}'s invisibility-based plan.` },
  { trait: 'reliableDisable', vulnerability: 'mobilityReliant', strength: 2, verb: (ability, enemy) => `${ability} gives a way to hold ${enemy} in place despite their mobility.` },
  { trait: 'catch', vulnerability: 'mobilityReliant', strength: 2, verb: (ability, enemy) => `${ability} helps close the distance on ${enemy}'s mobile escape pattern.` },
  { trait: 'reliableDisable', vulnerability: 'kitable', strength: 1, verb: (ability, enemy) => `${ability} can lock down ${enemy} before they can kite the fight.` },
  { trait: 'catch', vulnerability: 'kitable', strength: 2, verb: (ability, enemy) => `${ability} gives the draft a way to reach ${enemy} at range.` },
  { trait: 'waveClear', vulnerability: 'illusionReliant', strength: 2, verb: (ability, enemy) => `${ability} clears the illusion bodies ${enemy} relies on.` },
  { trait: 'waveClear', vulnerability: 'summonReliant', strength: 2, verb: (ability, enemy) => `${ability} clears the summons that power ${enemy}'s game plan.` },
  { trait: 'dispel', vulnerability: 'buffReliant', strength: 2, verb: (ability, enemy) => `${ability} can strip a key buff from ${enemy}.` },
];

export function mechanicalCountersFor(hero: Hero, enemies: Hero[]): CounterEvidence[] {
  const out: CounterEvidence[] = [];
  for (const enemy of enemies) {
    const slugA = hero.slug;
    const slugB = enemy.slug;
    const curated = MECHANICAL_COUNTERS.find((edge) => edge.from === slugA && edge.to === slugB);
    if (curated) {
      out.push({
        kind: 'mechanical',
        label: curated.label,
        detail: curated.detail,
        edge: curated.strength * 2,
        confidence: 'moderate',
        ability: curated.ability,
        abilityHeroSlugs: [hero.slug],
      });
      continue;
    }
    let best: { priority: number; strength: number; ability: string; text: string } | null = null;
    for (const rule of RULE_COUNTERS) {
      const trait = traitForNamed(hero, rule.trait);
      if (!trait?.ability || !hasVulnerability(enemy, rule.vulnerability)) continue;
      const priority = trait.strength * 2 + rule.strength;
      if (!best || priority > best.priority) {
        best = {
          priority,
          strength: trait.strength,
          ability: trait.ability,
          text: rule.verb(trait.ability, enemy.name),
        };
      }
    }
    if (best) {
      out.push({
        kind: 'mechanical',
        label: `Mechanical answer to ${enemy.name}`,
        detail: best.text,
        edge: best.strength * 1.6,
        confidence: 'limited',
        ability: best.ability,
        abilityHeroSlugs: [hero.slug],
      });
    }
  }
  return out.sort((a, b) => b.edge - a.edge);
}

/**
 * Full evidence list, unsliced. Candidate evaluation aggregates (sample
 * counts, sample games, confidence) must use this so the display top-8
 * slice can neither hide a matchup sample nor understate the evidence —
 * mirroring analyzeAntiSynergyAll.
 */
function countersAgainstAll(hero: Hero, enemies: Hero[]): CounterEvidence[] {
  const evidence: CounterEvidence[] = [];
  for (const enemy of enemies) {
    const sample = matchupSample(hero.id, enemy.id);
    if (sample) {
      const edge = sample.delta * 100;
      if (Math.abs(edge) >= 1.2 || sample.games >= 30) {
        evidence.push({
          kind: 'statistical',
          label:
            edge > 0
              ? `Favourable sample vs ${enemy.name}`
              : edge < 0
                ? `Unfavourable sample vs ${enemy.name}`
                : `Even sample vs ${enemy.name}`,
          detail: `${round1(sample.rate * 100)}% over ${sample.games.toLocaleString()} games; 95% CI ${round1(sample.low * 100)}–${round1(sample.high * 100)}%. Shrunk estimate: ${round1(sample.smoothed * 100)}%.`,
          edge,
          confidence: sample.confidence,
          games: sample.games,
          winRate: sample.rate,
          low: sample.low,
          high: sample.high,
        });
      }
    }
  }
  evidence.push(...mechanicalCountersFor(hero, enemies));
  return evidence.sort((a, b) => Math.abs(b.edge) - Math.abs(a.edge));
}

/** Display list: the eight strongest pieces of evidence. */
export function countersAgainst(hero: Hero, enemies: Hero[]): CounterEvidence[] {
  return countersAgainstAll(hero, enemies).slice(0, 8);
}

export function threatsAgainst(hero: Hero, targets: Hero[]): CounterEvidence[] {
  const out: CounterEvidence[] = [];
  for (const target of targets) {
    const sample = matchupSample(hero.id, target.id);
    if (sample) {
      out.push({
        kind: 'statistical',
        label: `${hero.name} vs ${target.name}`,
        detail: `${round1(sample.rate * 100)}% over ${sample.games.toLocaleString()} games.`,
        edge: sample.delta * 100,
        confidence: sample.confidence,
        games: sample.games,
        winRate: sample.rate,
        low: sample.low,
        high: sample.high,
      });
    }
    const mechanical = mechanicalCountersFor(hero, [target]);
    out.push(...mechanical);
  }
  return out.sort((a, b) => Math.abs(b.edge) - Math.abs(a.edge)).slice(0, 4);
}

const MODELED_SYNERGIES: Array<{
  a: Capability;
  b: Capability;
  strength: 1 | 2 | 3;
  label: string;
  detail: (ability: string, b: Hero) => string;
}> = [
  { a: 'initiation', b: 'teamfight', strength: 3, label: 'Engage into teamfight damage', detail: (ability, b) => `${ability} starts the fight and ${b.name}'s teamfight kit converts the commitment.` },
  { a: 'initiation', b: 'burstMagic', strength: 2, label: 'Engage into burst', detail: (ability, b) => `${ability} holds targets long enough for ${b.name}'s burst window.` },
  { a: 'initiation', b: 'burstPhysical', strength: 2, label: 'Engage into physical burst', detail: (ability, b) => `${ability} creates a stationary target for ${b.name}'s physical damage.` },
  { a: 'reliableDisable', b: 'burstMagic', strength: 2, label: 'Setup into magic burst', detail: (ability, b) => `${ability} sets a target for ${b.name}'s magic damage.` },
  { a: 'reliableDisable', b: 'burstPhysical', strength: 2, label: 'Setup into physical burst', detail: (ability, b) => `${ability} creates a reliable hit window for ${b.name}.` },
  { a: 'save', b: 'scaling', strength: 2, label: 'Protect the scaling core', detail: (ability, b) => `${ability} protects ${b.name}'s investment while the core reaches its timing.` },
  { a: 'heal', b: 'frontline', strength: 2, label: 'Sustain the front line', detail: (ability, b) => `${ability} keeps ${b.name} healthy while the frontline absorbs pressure.` },
  { a: 'aura', b: 'sustainedPhysical', strength: 2, label: 'Aura for sustained damage', detail: (ability, b) => `${ability} amplifies ${b.name}'s sustained damage pattern.` },
  { a: 'buff', b: 'sustainedPhysical', strength: 2, label: 'Buff the damage core', detail: (ability, b) => `${ability} improves ${b.name}'s damage or survivability in extended fights.` },
  { a: 'catch', b: 'burstMagic', strength: 2, label: 'Catch into magic burst', detail: (ability, b) => `${ability} finds the target ${b.name} needs to start their burst.` },
  { a: 'catch', b: 'burstPhysical', strength: 2, label: 'Catch into physical burst', detail: (ability, b) => `${ability} starts the pickoff for ${b.name}.` },
  { a: 'frontline', b: 'sustainedPhysical', strength: 2, label: 'Front line for a sustained carry', detail: (ability, b) => `${ability} creates space for ${b.name} to deal damage from behind the line.` },
  { a: 'waveClear', b: 'splitPush', strength: 2, label: 'Wave clear enables split pressure', detail: (ability, b) => `${ability} controls waves so ${b.name} can pressure a side lane.` },
];

export function synergiesFor(hero: Hero, allies: Hero[]): SynergyEvidence[] {
  const out: SynergyEvidence[] = [];
  for (const ally of allies) {
    const curated = SYNERGY_INDEX.get(pairKey(hero.slug, ally.slug));
    if (curated) {
      out.push({
        kind: 'curated',
        label: curated.label,
        detail: curated.detail,
        edge: curated.strength * 2,
        ability: curated.ability,
        abilityHeroSlugs: [hero.slug, ally.slug],
        execution: curated.execution,
        risk: curated.risk,
      });
      continue;
    }
    let best: { priority: number; strength: number; label: string; detail: string; ability: string; ownerSlug: string } | null = null;
    for (const rule of MODELED_SYNERGIES) {
      const forwardOwn = traitForNamed(hero, rule.a);
      const forwardPartner = traitFor(ally, rule.b);
      const forwardPriority = forwardOwn ? forwardOwn.strength * 2 + rule.strength : 0;
      if (forwardOwn?.ability && forwardPartner && (!best || forwardPriority > best.priority)) {
        best = {
          priority: forwardPriority,
          strength: forwardOwn.strength,
          label: rule.label,
          detail: rule.detail(forwardOwn.ability, ally),
          ability: forwardOwn.ability,
          ownerSlug: hero.slug,
        };
      }
      const reverseOwn = traitForNamed(ally, rule.a);
      const reversePartner = traitFor(hero, rule.b);
      const reversePriority = reverseOwn ? reverseOwn.strength * 2 + rule.strength : 0;
      if (reverseOwn?.ability && reversePartner && (!best || reversePriority > best.priority)) {
        best = {
          priority: reversePriority,
          strength: reverseOwn.strength,
          label: rule.label,
          detail: rule.detail(reverseOwn.ability, hero),
          ability: reverseOwn.ability,
          ownerSlug: ally.slug,
        };
      }
    }
    // Saving a greedy or easily-kited ally is a real team-building concern,
    // even when the save itself is not a damage combo.
    const ownSave = traitForNamed(hero, 'save');
    if (ownSave?.ability && (hasVulnerability(ally, 'greedyTiming') || hasVulnerability(ally, 'kitable'))) {
      const priority = ownSave.strength * 2 + 2;
      if (!best || priority >= best.priority) {
        best = {
          priority,
          strength: Math.max(ownSave.strength, 2),
          label: 'Save for a vulnerable core',
          detail: `${ownSave.ability} gives ${ally.name} a recovery window when the core is caught out.`,
          ability: ownSave.ability,
          ownerSlug: hero.slug,
        };
      }
    }
    const allySave = traitForNamed(ally, 'save');
    if (allySave?.ability && (hasVulnerability(hero, 'greedyTiming') || hasVulnerability(hero, 'kitable'))) {
      const priority = allySave.strength * 2 + 2;
      if (!best || priority >= best.priority) {
        best = {
          priority,
          strength: Math.max(allySave.strength, 2),
          label: 'Save for a vulnerable core',
          detail: `${allySave.ability} gives ${hero.name} a recovery window when the core is caught out.`,
          ability: allySave.ability,
          ownerSlug: ally.slug,
        };
      }
    }
    if (best) {
      out.push({
        kind: 'mechanical',
        label: best.label,
        detail: best.detail,
        edge: best.strength * 2,
        ability: best.ability,
        abilityHeroSlugs: [best.ownerSlug],
      });
    }
  }
  return out.sort((a, b) => b.edge - a.edge).slice(0, 4);
}

function comboEvidence(combo: (typeof CURATED_COMBOS)[number]): SynergyEvidence {
  const members = combo.heroes.map((slug) => HEROES.find((hero) => hero.slug === slug));
  return {
    kind: 'curated',
    label: combo.name,
    detail: combo.detail,
    edge: 5,
    ability: combo.abilities.join(' · '),
    abilityHeroSlugs: [...combo.heroes],
    execution: combo.execution,
    risk: combo.risk,
    combo: members.map((hero, index) => hero?.name ?? combo.heroes[index]).join(' + '),
    comboHeroes: members.filter((hero): hero is Hero => Boolean(hero)),
  };
}

export function combosFor(heroes: Hero[]): SynergyEvidence[] {
  const present = new Set(heroes.map((hero) => hero.slug));
  const out: SynergyEvidence[] = [];
  for (const combo of CURATED_COMBOS) {
    if (combo.heroes.every((slug) => present.has(slug))) {
      out.push(comboEvidence(combo));
    }
  }
  return out;
}

export function combosForCandidate(candidate: Hero, allies: Hero[]): SynergyEvidence[] {
  // Only combos the candidate actually completes count as candidate synergy.
  // Ally-only combos are team context (shown by team analysis), but crediting
  // them to every candidate inflates each score and can displace a genuine
  // candidate synergy from the top-3 scoring slots.
  const allySlugs = new Set(allies.map((hero) => hero.slug));
  const out: SynergyEvidence[] = [];
  for (const combo of CURATED_COMBOS) {
    if (!combo.heroes.includes(candidate.slug)) continue;
    // Unreachable when the candidate is not already an ally (the pool
    // precondition); kept as protection against a caller that violates it.
    if (combo.heroes.every((slug) => allySlugs.has(slug))) continue;
    if (combo.heroes.every((slug) => allySlugs.has(slug) || slug === candidate.slug)) {
      out.push(comboEvidence(combo));
    }
  }
  return out;
}

export interface DimensionDef {
  key: string;
  label: string;
  weights: Partial<Record<Capability, number>>;
  cap: number;
  target: number;
  note: string;
}

export const DIMENSIONS: DimensionDef[] = [
  { key: 'initiation', label: 'Initiation', weights: { initiation: 3, catch: 2, mobility: 1 }, cap: 10, target: 55, note: 'Ways to start a fight on your terms.' },
  { key: 'disable', label: 'Reliable disable', weights: { reliableDisable: 3, softDisable: 1 }, cap: 9, target: 55, note: 'Hard control that does not depend on the enemy walking into it.' },
  { key: 'save', label: 'Save / protection', weights: { save: 3, heal: 2, dispel: 1 }, cap: 10, target: 45, note: 'Tools that answer a burst window or a key debuff.' },
  { key: 'teamfight', label: 'Teamfight', weights: { teamfight: 3, counterInitiation: 2, initiation: 1 }, cap: 12, target: 55, note: 'Strength in a committed five-versus-five.' },
  { key: 'burst', label: 'Burst damage', weights: { burstMagic: 2, burstPhysical: 2 }, cap: 10, target: 45, note: 'Ability to delete a target inside one control window.' },
  { key: 'sustained', label: 'Sustained damage', weights: { sustainedPhysical: 3, scaling: 1 }, cap: 12, target: 45, note: 'Damage that keeps coming after the first spell rotation.' },
  { key: 'waveClear', label: 'Wave clear', weights: { waveClear: 3 }, cap: 9, target: 45, note: 'Defends lanes and accelerates farm.' },
  { key: 'tower', label: 'Tower pressure', weights: { towerPressure: 3, summons: 1 }, cap: 9, target: 40, note: 'Converts a won fight into buildings.' },
  { key: 'roshan', label: 'Roshan', weights: { roshan: 3, sustain: 1 }, cap: 9, target: 30, note: 'Objective speed and sustain for the pit.' },
  { key: 'catch', label: 'Catch', weights: { catch: 3, mobility: 1, softDisable: 1 }, cap: 10, target: 45, note: 'Ability to find and hold a target before a fight starts.' },
  { key: 'frontline', label: 'Front line', weights: { frontline: 3, sustain: 1 }, cap: 9, target: 45, note: 'A body that absorbs pressure and creates space.' },
  { key: 'sustain', label: 'Sustain', weights: { sustain: 3, heal: 2 }, cap: 9, target: 40, note: 'Recovery between and inside fights.' },
  { key: 'scaling', label: 'Scaling', weights: { scaling: 3 }, cap: 9, target: 50, note: 'Value that increases with items and levels.' },
  { key: 'lane', label: 'Lane pressure', weights: { lanePresence: 3 }, cap: 9, target: 40, note: 'Ability to win or stabilize the lane phase.' },
  { key: 'mobility', label: 'Mobility', weights: { mobility: 3, global: 1 }, cap: 9, target: 35, note: 'Positioning and map-speed tools.' },
  { key: 'objective', label: 'Objective control', weights: { towerPressure: 2, roshan: 2, summons: 1, waveClear: 1 }, cap: 12, target: 40, note: 'Buildings, Roshan and the map pressure around them.' },
];

function heroDimensionContribution(hero: Hero, def: DimensionDef): { raw: number; traits: string[]; topAbility?: string } {
  const profile = heroProfile(hero);
  let raw = 0;
  const traits: string[] = [];
  let topScore = 0;
  let topAbility: string | undefined;
  const seenKeys = new Set<string>();
  for (const trait of profile.traits) {
    const weight = def.weights[trait.key];
    if (!weight) continue;
    // A second trait with the same key (Lion: Hex + Earth Spike, both
    // reliableDisable 3) is real but diminishing: counting both at full
    // weight let a solo hero saturate a dimension (92/100) that no other
    // single hero reaches. Strongest counts full, repeats at 35%.
    const repeat = seenKeys.has(trait.key);
    seenKeys.add(trait.key);
    const weighted = trait.strength * weight * (repeat ? 0.35 : 1);
    raw += weighted;
    if (trait.ability) {
      traits.push(`${hero.name}: ${trait.ability}`);
      if (weighted > topScore) {
        topScore = weighted;
        topAbility = trait.ability;
      }
    }
  }
  return { raw, traits, topAbility };
}

/**
 * Trait dimensions only. Split out from `compositionFor` so candidate
 * evaluation can reuse the allies' dimensions once instead of rebuilding them
 * for every hero in the pool.
 */
function dimensionsFor(heroes: Hero[]): CompositionScore[] {
  return DIMENSIONS.map((def) => {
    const contributions = heroes.map((hero) => ({ hero, ...heroDimensionContribution(hero, def) }));
    const raw = contributions.reduce((sum, item) => sum + item.raw, 0);
    // Saturating curve: five heroes should not all read 100 simply because
    // several carry the same trait. This keeps the index comparative.
    const normalized = 100 * (1 - Math.pow(0.5, raw / (def.cap * 0.55)));
    return {
      key: def.key,
      label: def.label,
      value: Math.round(clamp(normalized, 0, 100)),
      contributors: contributions
        .filter((item) => item.raw > 0)
        .sort((a, b) => b.raw - a.raw)
        .slice(0, 3)
        .map((item) => item.hero.name),
      note: def.note,
    };
  });
}

export function compositionFor(heroes: Hero[], side: Side, positioned: Array<{ hero: Hero; position: Position }> = []): TeamComposition {
  const dimensions: CompositionScore[] = dimensionsFor(heroes);

  let physical = 0;
  let magical = 0;
  let mixed = 0;
  for (const hero of heroes) {
    const damage = heroProfile(hero).damage;
    if (damage === 'physical') physical += 1;
    else if (damage === 'magical') magical += 1;
    else mixed += 1;
  }
  const total = heroes.length || 1;
  const physicalShare = (physical + mixed * 0.5) / total;
  const magicalShare = (magical + mixed * 0.5) / total;
  dimensions.push({
    key: 'damageBalance',
    label: 'Damage balance',
    value: heroes.length === 0 ? 0 : Math.round(clamp(100 - Math.abs(physicalShare - magicalShare) * 100, 0, 100)),
    contributors: [
      ...heroes.filter((hero) => heroProfile(hero).damage === 'physical').map((hero) => hero.name),
      ...heroes.filter((hero) => heroProfile(hero).damage === 'magical').map((hero) => hero.name),
      ...heroes.filter((hero) => heroProfile(hero).damage === 'mixed').map((hero) => hero.name),
    ].slice(0, 3),
    note: 'A balanced mix is harder to answer with a single resistance item.',
  });

  const needs = dimensions
    .filter((dimension) => {
      const def = DIMENSIONS.find((entry) => entry.key === dimension.key);
      return def && dimension.value < def.target;
    })
    .sort((a, b) => {
      const ta = DIMENSIONS.find((entry) => entry.key === a.key)?.target ?? 0;
      const tb = DIMENSIONS.find((entry) => entry.key === b.key)?.target ?? 0;
      return a.value - ta - (b.value - tb);
    })
    .slice(0, 5)
    .map((dimension) => {
      if (dimension.value < 25) return `Critical ${dimension.label.toLowerCase()} gap`;
      if (dimension.value < 45) return `Limited ${dimension.label.toLowerCase()}`;
      return `Could add ${dimension.label.toLowerCase()}`;
    });

  const identities: string[] = [];
  for (const dimension of dimensions) {
    // A one-hero lineup trivially scores 100 on damage balance; that is not
    // a "strong balance" identity (same >=3 guard as the heavy profiles).
    if (dimension.key === 'damageBalance' && heroes.length < 3) continue;
    if (dimension.value >= 70) identities.push(`Strong ${dimension.label.toLowerCase()}`);
    // An empty/partial lineup is trivially "weak" everywhere; that is not an
    // identity. Same >=3 guard as damage balance / heavy profiles.
    if (dimension.value <= 30 && heroes.length >= 3) identities.push(`Weak ${dimension.label.toLowerCase()}`);
  }
  if (physicalShare >= 0.7 && heroes.length >= 3) identities.push('Physical-heavy damage profile');
  if (magicalShare >= 0.7 && heroes.length >= 3) identities.push('Magical-heavy damage profile');

  const antiSynergy = analyzeAntiSynergy(heroes, positioned);
  // Exported shares are a true partition of the lineup (raw hero counts,
  // largest-remainder rounded to sum to exactly 100). The effective shares
  // above (mixed heroes counting half/half) stay internal for balance scoring;
  // reporting them alongside the raw mixed share summed past 100%.
  const rawShares = (
    [
      ['physical', physical],
      ['magical', magical],
      ['mixed', mixed],
    ] as const
  ).map(([key, count]) => {
    const exact = heroes.length === 0 ? 0 : (count / total) * 100;
    return { key, value: Math.floor(exact), fraction: exact - Math.floor(exact) };
  });
  let remainder = heroes.length === 0 ? 0 : 100 - rawShares.reduce((sum, entry) => sum + entry.value, 0);
  const damageMix = { physical: 0, magical: 0, mixed: 0 } as Record<'physical' | 'magical' | 'mixed', number>;
  for (const entry of rawShares) damageMix[entry.key] = entry.value;
  for (const entry of [...rawShares].sort((a, b) => b.fraction - a.fraction)) {
    if (remainder <= 0) break;
    damageMix[entry.key] += 1;
    remainder -= 1;
  }
  return {
    side,
    heroes,
    dimensions,
    identities: Array.from(new Set(identities)).slice(0, 8),
    needs,
    antiSynergy,
    damageMix,
  };
}

function joinNames(heroes: Hero[]): string {
  const names = heroes.map((hero) => hero.name);
  if (names.length <= 1) return names[0] ?? '';
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

const SEVERITY_RANK: Record<AntiSynergyFinding['severity'], number> = { high: 3, medium: 2, low: 1 };

/** Full finding list, unsliced. Candidate evaluation compares against this so
 * the display top-7 slice can neither hide a new finding nor invent one. */
function analyzeAntiSynergyAll(
  heroes: Hero[],
  positioned: Array<{ hero: Hero; position: Position }> = [],
): AntiSynergyFinding[] {
  const findings: AntiSynergyFinding[] = [];
  const traits = new Map<Capability, number>();
  for (const hero of heroes) {
    for (const trait of heroProfile(hero).traits) {
      traits.set(trait.key, (traits.get(trait.key) ?? 0) + trait.strength);
    }
  }
  const greedy = heroes.filter((hero) => hasVulnerability(hero, 'greedyTiming'));
  const singleTarget = heroes.filter((hero) => hasVulnerability(hero, 'singleTarget'));
  const noDisable = (traits.get('reliableDisable') ?? 0) === 0;
  const noSave = (traits.get('save') ?? 0) === 0;
  const noFrontline = (traits.get('frontline') ?? 0) === 0;
  const noInitiation = (traits.get('initiation') ?? 0) + (traits.get('catch') ?? 0) === 0;
  const noWaveClear = (traits.get('waveClear') ?? 0) === 0;

  for (let i = 0; i < heroes.length; i += 1) {
    for (let j = i + 1; j < heroes.length; j += 1) {
      const friction = FRICTION_INDEX.get(pairKey(heroes[i].slug, heroes[j].slug));
      if (friction) {
        findings.push({
          label: friction.label,
          detail: friction.detail,
          severity: 'medium',
          compensation: friction.compensation,
        });
      }
    }
  }

  if (heroes.length >= 3 && greedy.length >= 2) {
    findings.push({
      label: 'Greedy timing overlap',
      detail: `${joinNames(greedy)} ${greedy.length === 2 ? 'both want' : 'all want'} protected farm before their strong window. The draft can concede too much early map control.`,
      severity: greedy.length >= 3 ? 'high' : 'medium',
      compensation: 'Add an early-tempo core or a support who can create space; decide which core gets the protected lane.',
    });
  }
  if (heroes.length >= 3 && singleTarget.length >= 2) {
    findings.push({
      label: 'Single-target concentration',
      detail: `${joinNames(singleTarget)} prefer to remove one target at a time. Enemy saves and BKB can waste the team's main damage window.`,
      severity: singleTarget.length >= 3 ? 'high' : 'low',
      compensation: 'Add AoE damage or a second independent threat so the enemy cannot answer the whole draft with one save.',
    });
  }
  if (heroes.length >= 3 && noDisable) {
    findings.push({
      label: 'No reliable disable',
      detail: 'The lineup has no reliable hard control. Mobile cores can disengage from every fight the team starts.',
      severity: 'high',
      compensation: 'Add a targeted stun, root or instant area disable before adding more damage.',
    });
  }
  if (heroes.length >= 3 && noInitiation) {
    findings.push({
      label: 'No reliable engage',
      detail: 'The draft lacks a way to start a fight or catch a target. It may be forced to react to the enemy’s first move.',
      severity: 'high',
      compensation: 'Add an initiator or a long-range catch tool; otherwise draft for defense and counter-engage.',
    });
  }
  if (heroes.length >= 3 && noSave) {
    findings.push({
      label: 'No defensive save',
      detail: 'There is no save or strong defensive cooldown to answer a burst window. A single caught core can end the fight.',
      severity: 'medium',
      compensation: 'Add a save support or a hero that can pre-emptively protect the primary damage dealer.',
    });
  }
  if (heroes.length >= 3 && noFrontline) {
    findings.push({
      label: 'No front line',
      detail: 'The team lacks a durable body to absorb the first rotation. Ranged cores may be forced to fight from disadvantageous positions.',
      severity: 'medium',
      compensation: 'Add a durable offlaner or a hero that creates space without needing to be the primary damage dealer.',
    });
  }
  if (heroes.length >= 3 && noWaveClear) {
    findings.push({
      label: 'No wave clear',
      detail: 'The lineup cannot quickly reset a pushed lane, which makes enemy split pressure and tower sieges harder to answer.',
      severity: 'low',
      compensation: 'Add area damage or a summon that can hold a lane without committing a core.',
    });
  }
  if (positioned.length >= 3) {
    const counts = new Map<Position, number>();
    for (const entry of positioned) counts.set(entry.position, (counts.get(entry.position) ?? 0) + 1);
    const duplicate = [...counts.entries()].find(([, count]) => count > 1);
    if (duplicate) {
      const names = positioned.filter((entry) => entry.position === duplicate[0]).map((entry) => entry.hero.name);
      findings.push({
        label: `Two heroes assigned to ${POSITION_LABELS[duplicate[0]]}`,
        detail: `${names.join(' and ')} are both assigned to position ${duplicate[0]}. Positions are flexible, but the lane and farm plan need a clear owner.`,
        severity: 'low',
        compensation: 'Move one hero to a different position or deliberately plan a lane swap.',
      });
    }
    const missing = POSITIONS.filter((position) => !counts.has(position));
    // A partial 4-hero draft naturally still has one open position waiting for
    // its fifth pick; flagging that as missing penalizes every 4th-pick option.
    if (missing.length > 0 && positioned.length >= 5) {
      findings.push({
        label: 'Unassigned positions',
        detail: `No hero is assigned to ${missing.map((position) => `P${position}`).join(', ')}. Lane analysis will be incomplete.`,
        severity: 'low',
        compensation: 'Assign the remaining positions so the lane model can compare both sides.',
      });
    }
  }

  return findings.sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity]);
}

/** Display list: the seven most severe findings. */
export function analyzeAntiSynergy(
  heroes: Hero[],
  positioned: Array<{ hero: Hero; position: Position }> = [],
): AntiSynergyFinding[] {
  return analyzeAntiSynergyAll(heroes, positioned).slice(0, 7);
}

function teamWithPositions(picks: Array<{ heroId: number; position: Position }>): Array<{ hero: Hero; position: Position }> {
  return picks
    .map((pick) => ({ hero: HERO_BY_ID.get(pick.heroId), position: pick.position }))
    .filter((entry): entry is { hero: Hero; position: Position } => Boolean(entry.hero));
}

export function teamHeroes(state: DraftState, side: Side): Hero[] {
  return getTeamPicks(state, side)
    .map((pick) => HERO_BY_ID.get(pick.heroId))
    .filter((hero): hero is Hero => Boolean(hero));
}

export function teamPositions(state: DraftState, side: Side): Array<{ hero: Hero; position: Position }> {
  return teamWithPositions(getTeamPicks(state, side));
}

export function teamComposition(state: DraftState, side: Side): TeamComposition {
  return compositionFor(teamHeroes(state, side), side, teamPositions(state, side));
}

function roleFit(hero: Hero, position: Position) {
  const weight = heroProfile(hero).positions[position] ?? 0;
  const score = weight >= 1 ? 10 : weight >= 0.5 ? 7 : weight >= 0.25 ? 4 : 1;
  const preferred = (Object.entries(heroProfile(hero).positions) as Array<[string, number]>)
    .filter(([, value]) => value > 0)
    .sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))
    .map(([pos]) => Number(pos) as Position);
  return { score, preferred, isNatural: weight >= 0.5 };
}

function metaEvidence(hero: Hero) {
  const meta = heroMeta(hero.id);
  if (!meta || meta.pubRate === null) {
    return { rate: null, picks: meta?.pubPicks ?? 0, delta: 0, confidence: 'insufficient' as Confidence, pickShare: 0, proRate: meta?.proRate ?? null };
  }
  const confidence: Confidence =
    meta.pubPicks >= 100_000 ? 'strong' : meta.pubPicks >= 20_000 ? 'moderate' : meta.pubPicks >= 2_000 ? 'limited' : 'insufficient';
  return {
    rate: meta.pubRate,
    picks: meta.pubPicks,
    delta: meta.pubRate - 0.5,
    confidence,
    pickShare: TOTAL_PUB_PICKS > 0 ? (meta.pubPicks / TOTAL_PUB_PICKS) * 100 : 0,
    proRate: meta.proRate,
  };
}

function dimensionGapFit(
  candidate: Hero,
  currentDimensions: CompositionScore[],
): { points: number; reasons: RecommendationReason[] } {
  let points = 0;
  const reasons: RecommendationReason[] = [];
  for (const def of DIMENSIONS) {
    const currentValue = currentDimensions.find((dimension) => dimension.key === def.key)?.value ?? 0;
    const gap = Math.max(0, def.target - currentValue);
    if (gap <= 0) continue;
    const contribution = heroDimensionContribution(candidate, def);
    if (contribution.raw <= 0) continue;
    const ratio = clamp(contribution.raw / def.cap, 0, 1);
    const value = ratio * (gap / def.target) * 3.2;
    points += value;
    if (value > 0) {
      // Cite the same ability the structured `ability` field (and its icon)
      // names: traits[0] is profile order, which can differ from the
      // highest-weighted trait topAbility selects.
      const cited = contribution.topAbility
        ? (contribution.traits.find((trait) => trait.endsWith(`: ${contribution.topAbility}`)) ?? contribution.topAbility)
        : (contribution.traits[0] ?? candidate.name);
      reasons.push({
        kind: 'composition',
        text: `Adds ${def.label.toLowerCase()}: ${cited}.`,
        weight: value,
        ability: contribution.topAbility,
        abilityHeroSlugs: [candidate.slug],
        evidence: 'modelled',
      });
    }
  }
  // Displayed weights must account for the points: scale to the cap, show
  // the top three, and fold everything unlisted into one aggregate reason
  // instead of silently dropping it from the accounting.
  const capped = clamp(points, 0, 14);
  const scale = points > 0 ? capped / points : 1;
  const sorted = reasons
    .map((reason) => ({ ...reason, weight: reason.weight * scale }))
    .sort((a, b) => b.weight - a.weight);
  const shown = sorted.slice(0, 3);
  const remainder = capped - shown.reduce((sum, reason) => sum + reason.weight, 0);
  if (remainder > 0.01) {
    shown.push({
      kind: 'composition',
      text: 'Other composition fit across the remaining dimensions.',
      weight: remainder,
      evidence: 'modelled',
    });
  }
  return { points: capped, reasons: shown };
}

interface LaneResult {
  score: number;
  label: string;
  notes: string[];
  own: Hero[];
  enemy: Hero[];
}

function laneScoreFor(own: Hero[], enemy: Hero[]): LaneResult | null {
  if (!own.length || !enemy.length) return null;
  let score = 50;
  const notes: string[] = [];
  const ownDisable = own.reduce((sum, hero) => sum + (traitFor(hero, 'reliableDisable')?.strength ?? 0), 0);
  const ownSustain = own.reduce((sum, hero) => sum + (traitFor(hero, 'sustain')?.strength ?? 0) + (traitFor(hero, 'heal')?.strength ?? 0) * 0.5, 0);
  const enemySustain = enemy.reduce((sum, hero) => sum + (traitFor(hero, 'sustain')?.strength ?? 0) + (traitFor(hero, 'heal')?.strength ?? 0) * 0.5, 0);
  const ownPresence = own.reduce((sum, hero) => sum + (traitFor(hero, 'lanePresence')?.strength ?? 0), 0);
  const enemyPresence = enemy.reduce((sum, hero) => sum + (traitFor(hero, 'lanePresence')?.strength ?? 0), 0);
  score += (ownPresence - enemyPresence) * 2.4;
  score += (ownSustain - enemySustain) * 2.2;
  score += (ownDisable - enemy.reduce((sum, hero) => sum + (traitFor(hero, 'reliableDisable')?.strength ?? 0), 0)) * 1.6;
  if (own.some((hero) => hero.attack === 'Ranged') && enemy.every((hero) => hero.attack === 'Melee')) {
    score += 3;
    notes.push('Ranged into a melee lane: easier harass and safer last hits.');
  }
  if (own.every((hero) => hero.attack === 'Melee') && enemy.some((hero) => hero.attack === 'Ranged')) {
    score -= 3;
    notes.push('Melee into ranged: expect more harass and contested pulls.');
  }

  let sampleCount = 0;
  let sampleEdge = 0;
  for (const ours of own) {
    for (const theirs of enemy) {
      const sample = matchupSample(ours.id, theirs.id);
      if (sample) {
        sampleCount += sample.games;
        sampleEdge += sample.delta * CONFIDENCE_WEIGHT[sample.confidence];
      }
      // Curated mechanics are scored once, in the matchup component of the
      // candidate evaluation. Adding them here too would double-count the same
      // ability interaction (for example a lane silence and a matchup silence).
    }
  }
  if (sampleCount > 0) {
    score += clamp(sampleEdge * 7, -8, 8);
    if (Math.abs(sampleEdge) >= 0.015) {
      notes.push(`Pair samples ${sampleEdge > 0 ? 'favour' : 'pressure'} this lane (${sampleCount.toLocaleString()} games).`);
    }
  }
  score = clamp(score, 5, 95);
  const label = score >= 62 ? 'Favourable' : score >= 54 ? 'Slight edge' : score >= 46 ? 'Even' : score >= 38 ? 'Slight deficit' : 'Difficult';
  // Only the side's own tools belong in its outlook; an enemy ability cited
  // here would read as if this lane owned it.
  const abilityNote = own
    .flatMap((hero) => heroProfile(hero).traits)
    .find((trait) => trait.ability && (trait.key === 'lanePresence' || trait.key === 'sustain' || trait.key === 'reliableDisable'));
  if (abilityNote?.ability) notes.push(`Lane tools include ${abilityNote.ability}.`);
  return { score: Math.round(score), label, notes: notes.slice(0, 3), own, enemy };
}

function picksInLane(side: 'safe' | 'mid' | 'off', picks: Array<{ heroId: number; position: Position }>): Hero[] {
  const positionMap: Record<'safe' | 'mid' | 'off', Position[]> = {
    safe: [1, 5],
    mid: [2],
    off: [3, 4],
  };
  return picks
    .filter((pick) => positionMap[side].includes(pick.position))
    .map((pick) => HERO_BY_ID.get(pick.heroId))
    .filter((hero): hero is Hero => Boolean(hero));
}

function lanesForSide(state: DraftState, side: Side): LaneOutlook[] {
  const own = getTeamPicks(state, side);
  const enemy = getTeamPicks(state, side === 'radiant' ? 'dire' : 'radiant');
  const out: LaneOutlook[] = [];
  const enemySide = (lane: 'safe' | 'mid' | 'off'): 'safe' | 'mid' | 'off' => (lane === 'safe' ? 'off' : lane === 'off' ? 'safe' : 'mid');
  for (const lane of ['safe', 'mid', 'off'] as const) {
    const ownHeroes = picksInLane(lane, own);
    const enemyHeroes = picksInLane(enemySide(lane), enemy);
    const result = laneScoreFor(ownHeroes, enemyHeroes);
    if (result) {
      out.push({ side, lane, own: result.own, enemy: result.enemy, score: result.score, label: result.label, notes: result.notes });
    }
  }
  return out;
}

function laneFitForCandidate(
  candidate: Hero,
  position: Position,
  allyPositions: Array<{ hero: Hero; position: Position }>,
  enemyPicks: Array<{ heroId: number; position: Position }>,
): LaneResult | null {
  const lane = position === 2 ? 'mid' : position === 1 || position === 5 ? 'safe' : 'off';
  const partnerPositions: Record<typeof lane, Position[]> = {
    safe: [1, 5],
    mid: [2],
    off: [3, 4],
  };
  const partner = allyPositions.find(
    (entry) =>
      entry.hero.id !== candidate.id && entry.position !== position && partnerPositions[lane].includes(entry.position),
  );
  const own = partner ? [candidate, partner.hero] : [candidate];
  const enemyLane = enemyPicks
    .filter((pick) => {
      if (lane === 'safe') return [3, 4].includes(pick.position);
      if (lane === 'off') return [1, 5].includes(pick.position);
      return pick.position === 2;
    })
    .map((pick) => HERO_BY_ID.get(pick.heroId))
    .filter((hero): hero is Hero => Boolean(hero));
  return laneScoreFor(own, enemyLane);
}

export interface RecommendationOptions {
  position?: Position | null;
  limit?: number;
  /**
   * Quick Draft replace flow: the ally currently occupying the target slot.
   * The candidate is evaluated as that hero's replacement (the occupant is
   * excluded from allies/positions/composition), not as a sixth addition —
   * otherwise every candidate is charged a false duplicate-position
   * anti-synergy and credited with synergies/combos involving the hero who
   * would leave.
   */
  replaceHeroId?: number | null;
}

export interface CandidateEvaluation {
  recommendation: HeroRecommendation;
  rawReasons: RecommendationReason[];
}

interface EvaluationPool {
  dimensions: CompositionScore[];
  /** Worst severity rank per existing anti-synergy label among the allies. */
  antiSeverityByLabel: Map<string, number>;
}

/** Scale a component's reason weights so they sum to its capped total. */
function scaleReasonsToTotal(reasons: RecommendationReason[], rawTotal: number, cappedTotal: number): void {
  if (rawTotal === 0 || rawTotal === cappedTotal) return;
  const scale = cappedTotal / rawTotal;
  for (const reason of reasons) reason.weight *= scale;
}

function evaluateCandidate(
  candidate: Hero,
  position: Position,
  allies: Hero[],
  enemies: Hero[],
  enemyPicks: Array<{ heroId: number; position: Position }>,
  allyPositions: Array<{ hero: Hero; position: Position }>,
  context: AnalysisContext,
  pool: EvaluationPool,
): CandidateEvaluation {
  // Unsliced evidence: reasons/display slice below, but the aggregates
  // (statSamples, maxSample, mechanical count, sampleGames) describe the
  // full evidence set, not the display truncation.
  const counters = countersAgainstAll(candidate, enemies);
  const synergies = [...synergiesFor(candidate, allies), ...combosForCandidate(candidate, allies)].sort((a, b) => b.edge - a.edge);
  const role = roleFit(candidate, position);
  const composition = dimensionGapFit(candidate, pool.dimensions);
  const lane = laneFitForCandidate(candidate, position, allyPositions, enemyPicks);
  const meta = metaEvidence(candidate);
  const reasons: RecommendationReason[] = [];

  let counterPoints = 0;
  const counterReasons: RecommendationReason[] = [];
  for (const evidence of counters.slice(0, 4)) {
    const weight =
      evidence.kind === 'statistical'
        ? clamp((evidence.edge ?? 0) * 1.1 * CONFIDENCE_WEIGHT[evidence.confidence], -8, 8)
        : clamp(evidence.edge * 1.15, -8, 8);
    counterPoints += weight;
    counterReasons.push({
      kind: evidence.kind === 'mechanical' ? 'mechanical' : 'matchup',
      text:
        evidence.kind === 'statistical'
          ? `${evidence.label}: ${Math.round((evidence.winRate ?? 0) * 100)}% across ${evidence.games?.toLocaleString()} games (${evidence.confidence} sample).`
          : `${evidence.ability ?? 'Mechanical answer'}: ${evidence.detail}`,
      weight,
      ability: evidence.ability,
      abilityHeroSlugs: evidence.abilityHeroSlugs,
      evidence: evidence.kind === 'statistical' ? 'statistical' : 'curated',
      confidence: evidence.confidence,
    });
  }
  const rawCounterPoints = counterPoints;
  counterPoints = clamp(counterPoints, -14, 14);
  scaleReasonsToTotal(counterReasons, rawCounterPoints, counterPoints);
  reasons.push(...counterReasons);

  let synergyPoints = 0;
  const synergyReasons: RecommendationReason[] = [];
  for (const evidence of synergies.slice(0, 3)) {
    const weight = clamp(evidence.edge * 0.8, 0, 7);
    synergyPoints += weight;
    synergyReasons.push({
      kind: 'synergy',
      text: `${evidence.label}: ${evidence.detail}`,
      weight,
      ability: evidence.ability,
      abilityHeroSlugs: evidence.abilityHeroSlugs,
      evidence: evidence.kind === 'curated' ? 'curated' : 'modelled',
    });
  }
  const rawSynergyPoints = synergyPoints;
  synergyPoints = clamp(synergyPoints, 0, 14);
  scaleReasonsToTotal(synergyReasons, rawSynergyPoints, synergyPoints);
  reasons.push(...synergyReasons);

  const rolePoints = role.score * 1.1;
  // The score term and the displayed reason weight are the same number: an
  // off-role pick contributes rolePoints - 5 (negative for tertiary flexes),
  // rather than adding rolePoints to the score while claiming a penalty.
  const roleScoreTerm = role.isNatural ? rolePoints : rolePoints - 5;
  reasons.push({
    kind: 'role',
    text: role.isNatural
      ? `Natural ${POSITION_LABELS[position]} fit; the hero is comfortable in this role.`
      : `Off-role ${POSITION_LABELS[position]} pick; primary positions are ${role.preferred.map((pos) => `P${pos}`).join(', ') || 'unlisted'}.`,
    weight: roleScoreTerm,
    evidence: 'modelled',
  });

  reasons.push(...composition.reasons);

  let lanePoints = 0;
  if (lane) {
    lanePoints = clamp((lane.score - 50) * 0.22, -7, 7);
    reasons.push({
      kind: 'lane',
      text: `Lane outlook vs ${lane.enemy.map((hero) => hero.name).join(' + ')}: ${lane.label} (${lane.score}/100, modelled).`,
      weight: lanePoints,
      evidence: 'modelled',
    });
  }

  const metaPoints = meta.rate === null ? 0 : clamp(meta.delta * 100 * 0.7, -3, 3) * CONFIDENCE_WEIGHT[meta.confidence];
  if (meta.rate !== null) {
    reasons.push({
      kind: 'meta',
      text: `Rolling public win rate ${(meta.rate * 100).toFixed(1)}% across ${meta.picks.toLocaleString()} picks (${meta.confidence} sample; not patch-isolated).`,
      weight: metaPoints,
      evidence: 'statistical',
      confidence: meta.confidence,
    });
  }

  const nextAnti = analyzeAntiSynergyAll([...allies, candidate], [...allyPositions, { hero: candidate, position }]);
  // Charge only the severity increase: a label the allies already carry at a
  // lower severity (e.g. greedy overlap medium -> high when the candidate is
  // the third greedy hero) must still penalize the escalation, not vanish.
  const penaltyForRank = (rank: number) => (rank >= 3 ? 5 : rank === 2 ? 3 : rank === 1 ? 1.5 : 0);
  const worstByLabel = new Map<string, AntiSynergyFinding>();
  for (const finding of nextAnti) {
    const existing = worstByLabel.get(finding.label);
    if (!existing || SEVERITY_RANK[finding.severity] > SEVERITY_RANK[existing.severity]) {
      worstByLabel.set(finding.label, finding);
    }
  }
  let antiPenalty = 0;
  let escalatedCount = 0;
  const antiReasons: RecommendationReason[] = [];
  for (const finding of worstByLabel.values()) {
    const rank = SEVERITY_RANK[finding.severity];
    const previousRank = pool.antiSeverityByLabel.get(finding.label) ?? 0;
    if (rank <= previousRank) continue;
    const penalty = penaltyForRank(rank) - penaltyForRank(previousRank);
    antiPenalty += penalty;
    escalatedCount += 1;
    antiReasons.push({
      kind: 'antiSynergy',
      text: previousRank > 0 ? `Escalated: ${finding.label}: ${finding.detail}` : `${finding.label}: ${finding.detail}`,
      weight: -penalty,
      evidence: 'modelled',
    });
  }
  // The +1 escalation charge and the 12 cap are part of the score, so
  // they are folded into the displayed weights proportionally.
  const rawAntiPenalty = antiPenalty;
  if (escalatedCount > 0) antiPenalty += 1;
  antiPenalty = clamp(antiPenalty, 0, 12);
  scaleReasonsToTotal(antiReasons, -rawAntiPenalty, -antiPenalty);
  reasons.push(...antiReasons);

  const contextPenalty = context.rank !== 'all' ? 1.2 : 0;
  if (context.rank !== 'all') {
    reasons.push({
      kind: 'data',
      text: 'Bracket filter selected, but the shipped matchup sample is all-ranks; this recommendation is not bracket-specific.',
      weight: -contextPenalty,
      evidence: 'statistical',
      confidence: 'limited',
      pinned: true,
    });
  }
  const patchPenalty = context.patch !== DATASET.gamePatch ? 2 : 0;
  if (context.patch !== DATASET.gamePatch) {
    reasons.push({
      kind: 'data',
      text: `Curated mechanics and draft rules are verified for ${DATASET.gamePatch}; you are analysing ${context.patch}. Treat patch-sensitive interactions as unverified. The matchup sample is rolling across patches, not patch-isolated.`,
      weight: -patchPenalty,
      evidence: 'curated',
      confidence: 'limited',
      pinned: true,
    });
  }

  let score =
    50 + counterPoints + synergyPoints + roleScoreTerm + clamp(composition.points, 0, 14) + lanePoints + metaPoints - antiPenalty - contextPenalty - patchPenalty;
  if (enemies.length === 0) {
    // Blind-phase recommendations should not look like matchup reads.
    score = clamp(score, 35, 85);
  }
  score = clamp(Math.round(score), 1, 99);
  const category = score >= 72 ? 'strong' : score >= 58 ? 'solid' : score >= 45 ? 'situational' : 'weak';

  const statSamples = counters.filter((evidence) => evidence.kind === 'statistical' && (evidence.games ?? 0) >= 30).length;
  const maxSample = Math.max(0, ...counters.filter((evidence) => evidence.kind === 'statistical').map((evidence) => evidence.games ?? 0));
  const mechanical = counters.filter((evidence) => evidence.kind === 'mechanical').length;
  let confidence: Confidence =
    enemies.length === 0
      ? 'insufficient'
      : maxSample >= 200 && statSamples >= 3
        ? 'strong'
        : maxSample >= 80 && statSamples >= 1
          ? 'moderate'
          : statSamples >= 1 || mechanical >= 1 || synergies.length >= 1
            ? 'limited'
            : 'insufficient';
  if (context.rank !== 'all') confidence = downgradeConfidence(confidence);
  if (context.patch !== DATASET.gamePatch) confidence = downgradeConfidence(confidence);

  const positive = reasons.filter((reason) => reason.weight > 0).sort((a, b) => b.weight - a.weight);
  const negative = reasons.filter((reason) => reason.weight < 0).sort((a, b) => a.weight - b.weight);
  const mainReason =
    positive[0]?.text ??
    (negative[0]?.text ? `Main concern: ${negative[0].text}` : 'No strong contextual signal yet; this is a role- and composition-based read.');

  const evidenceSummary =
    enemies.length === 0
      ? 'Blind-phase read: no enemy picks, so no matchup evidence is claimed.'
      : `${statSamples} matchup sample${statSamples === 1 ? '' : 's'} ≥30 games · ${mechanical} mechanical note${mechanical === 1 ? '' : 's'} · ${synergies.length} synergy link${synergies.length === 1 ? '' : 's'}`;

  const suggestedPositions = role.preferred.length ? role.preferred.slice(0, 3) : [position];
  const sortedReasons = [...reasons].sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight));
  const pinnedReasons = sortedReasons.filter((reason) => reason.pinned);
  const unpinnedReasons = sortedReasons.filter((reason) => !reason.pinned);
  const shownUnpinned = unpinnedReasons.slice(0, Math.max(0, 7 - pinnedReasons.length));
  const shownReasons = [...shownUnpinned, ...pinnedReasons];
  const unlistedWeight = unpinnedReasons
    .slice(shownUnpinned.length)
    .reduce((sum, reason) => sum + reason.weight, 0);
  if (Math.abs(unlistedWeight) > 0.01) {
    shownReasons.push({
      kind: 'data',
      text: 'Smaller factors combined (see full evidence below).',
      weight: unlistedWeight,
      evidence: 'modelled',
    });
  }
  return {
    rawReasons: sortedReasons,
    recommendation: {
      hero: candidate,
      score,
      category,
      suggestedPositions,
      primaryPosition: position,
      reasons: shownReasons,
      mainReason,
      counters: counters.slice(0, 4),
      synergies: synergies.slice(0, 4),
      confidence,
      evidenceSummary,
      sampleGames: counters.reduce((sum, evidence) => sum + (evidence.games ?? 0), 0),
      partial: enemies.length === 0 || allies.length < 4,
    },
  };
}

export interface RankedCandidates {
  /** Best contextual fits, highest Draft Fit first. */
  picks: HeroRecommendation[];
  /** Weakest contextual fits. Relative to this draft state, not global tiering. */
  worst: HeroRecommendation[];
}

function bestOpenPositionFor(hero: Hero, open: Position[]): Position {
  if (open.length === 0) return 1;
  const positions = heroProfile(hero).positions;
  let best = open[0];
  let bestWeight = positions[best] ?? 0;
  for (let i = 1; i < open.length; i += 1) {
    const pos = open[i];
    const weight = positions[pos] ?? 0;
    if (weight > bestWeight) {
      bestWeight = weight;
      best = pos;
    }
  }
  return best;
}

/**
 * Evaluates the whole legal pool exactly once, then derives both the best and
 * worst reads. The UI used to run two full evaluations (best + worst) on every
 * draft change; the candidate work — matchup samples, synergy, composition,
 * anti-synergy — is identical for both.
 */
export function rankCandidates(
  state: DraftState,
  side: Side,
  context: AnalysisContext = DEFAULT_CONTEXT,
  options: RecommendationOptions & { worstLimit?: number } = {},
): RankedCandidates {
  const replaceHeroId = options.replaceHeroId ?? null;
  const allies = teamHeroes(state, side).filter((hero) => hero.id !== replaceHeroId);
  const enemyPicks = getTeamPicks(state, side === 'radiant' ? 'dire' : 'radiant');
  const enemies = enemyPicks.map((pick) => HERO_BY_ID.get(pick.heroId)).filter((hero): hero is Hero => Boolean(hero));
  const occupantPosition =
    replaceHeroId != null
      ? getTeamPicks(state, side).find((pick) => pick.heroId === replaceHeroId)?.position
      : undefined;
  const open = occupantPosition
    ? [...new Set<Position>([...openPositions(state, side), occupantPosition])].sort((a, b) => a - b)
    : openPositions(state, side);
  // Fail closed on a runtime-cast position: an invalid value must not leak
  // into primaryPosition or role/lane scoring.
  const fixedPosition = options.position != null && isPosition(options.position) ? options.position : null;
  const blocked = unavailableHeroIds(state);
  const candidates = HEROES.filter(
    (hero) => !blocked.has(hero.id) && (state.mode !== 'captains' || hero.cmEnabled),
  );
  const positions = teamPositions(state, side).filter((entry) => entry.hero.id !== replaceHeroId);
  const antiSeverityByLabel = new Map<string, number>();
  for (const finding of analyzeAntiSynergyAll(allies, positions)) {
    const rank = SEVERITY_RANK[finding.severity];
    antiSeverityByLabel.set(finding.label, Math.max(antiSeverityByLabel.get(finding.label) ?? 0, rank));
  }
  const pool: EvaluationPool = {
    dimensions: dimensionsFor(allies),
    antiSeverityByLabel,
  };
  const evaluations = candidates.map((candidate) => {
    const targetPosition =
      fixedPosition ??
      (open.length > 0 ? bestOpenPositionFor(candidate, open) : (preferredPositionsFor(candidate.id)[0] ?? 1));
    return evaluateCandidate(candidate, targetPosition, allies, enemies, enemyPicks, positions, context, pool)
      .recommendation;
  });
  evaluations.sort((a, b) => b.score - a.score || a.hero.name.localeCompare(b.hero.name));
  const worst = [...evaluations]
    .sort((a, b) => a.score - b.score || a.hero.name.localeCompare(b.hero.name))
    .slice(0, safeLimit(options.worstLimit, 5));
  return { picks: evaluations.slice(0, safeLimit(options.limit, 10)), worst };
}

export function recommendPicks(
  state: DraftState,
  side: Side,
  context: AnalysisContext = DEFAULT_CONTEXT,
  options: RecommendationOptions = {},
): HeroRecommendation[] {
  return rankCandidates(state, side, context, options).picks;
}

export function worstPicks(
  state: DraftState,
  side: Side,
  context: AnalysisContext = DEFAULT_CONTEXT,
  options: RecommendationOptions = {},
): HeroRecommendation[] {
  return rankCandidates(state, side, context, { ...options, worstLimit: options.limit ?? 5 }).worst;
}

export function banRecommendations(
  state: DraftState,
  side: Side,
  context: AnalysisContext = DEFAULT_CONTEXT,
  limit = 6,
): BanRecommendation[] {
  const ourHeroes = teamHeroes(state, side);
  const theirHeroes = teamHeroes(state, side === 'radiant' ? 'dire' : 'radiant');
  const blocked = unavailableHeroIds(state);
  const candidates = HEROES.filter((hero) => !blocked.has(hero.id) && (state.mode !== 'captains' || hero.cmEnabled));
  const out: BanRecommendation[] = [];
  for (const candidate of candidates) {
    const reasons: RecommendationReason[] = [];
    let score = 50;
    let statSamples = 0;
    let maxSample = 0;
    const threatScore = new Map<number, number>();
    const threatByHero = new Map<number, Hero>();
    for (const ours of ourHeroes) {
      const sample = matchupSample(candidate.id, ours.id);
      if (sample) {
        const points = clamp(sample.delta * 100 * 1.2 * CONFIDENCE_WEIGHT[sample.confidence], -8, 8);
        score += points;
        if (sample.delta > 0) {
          if (sample.games >= 30) statSamples += 1;
          maxSample = Math.max(maxSample, sample.games);
          threatByHero.set(ours.id, ours);
          threatScore.set(ours.id, (threatScore.get(ours.id) ?? 0) + points);
          reasons.push({
            kind: 'matchup',
            text: `Favourable head-to-head into ${ours.name}: ${Math.round(sample.rate * 100)}% over ${sample.games.toLocaleString()} games.`,
            weight: points,
            evidence: 'statistical',
            confidence: sample.confidence,
          });
        } else if (points < 0) {
          // Negative matchup points already lowered the score; surface them
          // as a reason so the displayed weights can account for the score.
          // threatTo/stat-sample confidence stay positive-only: an
          // unfavourable head-to-head is not a threat to our lineup.
          reasons.push({
            kind: 'matchup',
            text: `Unfavourable head-to-head into ${ours.name}: ${Math.round(sample.rate * 100)}% over ${sample.games.toLocaleString()} games.`,
            weight: points,
            evidence: 'statistical',
            confidence: sample.confidence,
          });
        }
      }
      const mechanical = mechanicalCountersFor(candidate, [ours]);
      for (const evidence of mechanical) {
        score += evidence.edge;
        if (evidence.edge > 0) {
          threatByHero.set(ours.id, ours);
          threatScore.set(ours.id, (threatScore.get(ours.id) ?? 0) + evidence.edge);
        }
        reasons.push({
          kind: 'mechanical',
          text: `${evidence.ability ?? 'Mechanical answer'} threatens ${ours.name}: ${evidence.detail}`,
          weight: evidence.edge,
          ability: evidence.ability,
          abilityHeroSlugs: evidence.abilityHeroSlugs,
          evidence: 'curated',
        });
      }
    }
    const threatTo = [...threatByHero.entries()]
      .sort((a, b) => (threatScore.get(b[0]) ?? 0) - (threatScore.get(a[0]) ?? 0))
      .map(([, hero]) => hero);
    if (theirHeroes.length > 0) {
      const synergies = synergiesFor(candidate, theirHeroes);
      for (const evidence of synergies.slice(0, 2)) {
        score += evidence.edge * 0.7;
        reasons.push({
          kind: 'synergy',
          text: `Fits their draft: ${evidence.detail}`,
          weight: evidence.edge * 0.7,
          ability: evidence.ability,
          abilityHeroSlugs: evidence.abilityHeroSlugs,
          evidence: evidence.kind === 'curated' ? 'curated' : 'modelled',
        });
      }
      // Completing a curated combo is exactly what a ban exists to prevent;
      // pick evaluation credits it, so ban evaluation must see it too.
      for (const evidence of combosForCandidate(candidate, theirHeroes)) {
        const weight = clamp(evidence.edge * 0.7, 0, 5);
        score += weight;
        reasons.push({
          kind: 'synergy',
          text: `Completes their combo: ${evidence.label}. ${evidence.detail}`,
          weight,
          ability: evidence.ability,
          abilityHeroSlugs: evidence.abilityHeroSlugs,
          evidence: 'curated',
        });
      }
    }
    const meta = metaEvidence(candidate);
    if (meta.rate !== null) {
      const points = clamp(meta.delta * 100 * 0.8, -2, 4);
      score += points;
      reasons.push({
        kind: 'meta',
        text: `Rolling public win rate ${(meta.rate * 100).toFixed(1)}% across ${meta.picks.toLocaleString()} picks; not patch-isolated.`,
        weight: points,
        evidence: 'statistical',
        confidence: meta.confidence,
      });
    }
    score = clamp(Math.round(score), 1, 99);
    let confidence: Confidence =
      reasons.length === 0
        ? 'insufficient'
        : maxSample >= 200 && statSamples >= 3
          ? 'strong'
          : maxSample >= 80 && statSamples >= 1
            ? 'moderate'
            : 'limited';
    if (context.rank !== 'all') confidence = downgradeConfidence(confidence);
    if (context.patch !== DATASET.gamePatch) confidence = downgradeConfidence(confidence);
    const sortedBanReasons = [...reasons].sort(
      (a, b) => b.weight - a.weight || Math.abs(b.weight) - Math.abs(a.weight),
    );
    const shownBanReasons = sortedBanReasons.slice(0, 5);
    const unlistedBanWeight = sortedBanReasons
      .slice(5)
      .reduce((sum, reason) => sum + reason.weight, 0);
    if (Math.abs(unlistedBanWeight) > 0.01) {
      shownBanReasons.push({
        kind: 'data',
        text: 'Smaller factors combined.',
        weight: unlistedBanWeight,
        evidence: 'modelled',
      });
    }
    out.push({
      hero: candidate,
      score,
      reasons: shownBanReasons,
      threatTo: threatTo.slice(0, 3),
      confidence,
    });
  }
  return out.sort((a, b) => b.score - a.score || a.hero.name.localeCompare(b.hero.name)).slice(0, safeLimit(limit, 6));
}

export function teamAnalysis(state: DraftState, side: Side): TeamAnalysis {
  const heroes = teamHeroes(state, side);
  const positions = teamPositions(state, side);
  const enemies = teamHeroes(state, side === 'radiant' ? 'dire' : 'radiant');
  const counters = heroes.map((hero) => ({ hero, evidence: countersAgainst(hero, enemies) }));
  const synergies: Array<{ heroes: Hero[]; evidence: SynergyEvidence[] }> = [];
  for (let i = 0; i < heroes.length; i += 1) {
    for (let j = i + 1; j < heroes.length; j += 1) {
      const evidence = synergiesFor(heroes[i], [heroes[j]]);
      if (evidence.length) synergies.push({ heroes: [heroes[i], heroes[j]], evidence });
    }
  }
  const combos = combosFor(heroes);
  for (const combo of combos) {
    // Structured membership first; the display-string split is only a
    // fallback for evidence objects built without it (identity must never
    // depend on a hero name not containing " + ").
    const memberIds = new Set((combo.comboHeroes ?? []).map((hero) => hero.id));
    const members = combo.comboHeroes
      ? heroes.filter((hero) => memberIds.has(hero.id))
      : heroes.filter((hero) => (combo.combo?.split(' + ') ?? []).includes(hero.name));
    synergies.push({
      heroes: members,
      evidence: [combo],
    });
  }
  return {
    composition: compositionFor(heroes, side, positions),
    counters,
    synergies,
    lanes: lanesForSide(state, side),
    openPositions: openPositions(state, side),
  };
}

export function laneOutlooks(state: DraftState, side: Side): LaneOutlook[] {
  return lanesForSide(state, side);
}

// Draft Advantage is deliberately context-independent: it is a comparative
// index of the two boards as-is, while bracket/patch mismatch penalties live
// in the per-candidate recommendations. `_context` is accepted for API
// symmetry with the other analysis entry points.
export function draftAdvantage(state: DraftState, _context: AnalysisContext = DEFAULT_CONTEXT): DraftAdvantage {
  const radiantHeroes = teamHeroes(state, 'radiant');
  const direHeroes = teamHeroes(state, 'dire');
  const complete = radiantHeroes.length === 5 && direHeroes.length === 5;
  const indexFor = (heroes: Hero[], enemies: Hero[]): number => {
    if (heroes.length === 0) return 50;
    const comp = dimensionsFor(heroes);
    const keys = ['initiation', 'disable', 'save', 'teamfight', 'waveClear', 'frontline', 'sustain', 'scaling'];
    const compAvg =
      keys.reduce((sum, key) => sum + (comp.find((dimension) => dimension.key === key)?.value ?? 0), 0) / keys.length;
    // Interpolate partial lineups around the neutral 50 baseline by lineup
    // coverage: at 0 heroes the score is 50 (the empty-team index), at 5 it
    // is pure compAvg. Interpolating (rather than adding a coverage bonus
    // that vanishes at 5) keeps the 4-to-5 transition continuous instead of
    // dropping up to ~6 points when a fifth hero barely moves compAvg.
    const compScore =
      heroes.length < 5 ? clamp(50 + (compAvg - 50) * Math.pow(heroes.length / 5, 0.55), 0, 100) : compAvg;
    // Statistical and mechanical edges are averaged over the same denominator
    // (the number of compared pairs). Dividing mechanical points by only the
    // sampled-pair count inflated sparse-stat matchups by pairs/sampledPairs.
    let statPoints = 0;
    let mechanicalPoints = 0;
    let pairCount = 0;
    for (const hero of heroes) {
      for (const enemy of enemies) {
        pairCount += 1;
        const sample = matchupSample(hero.id, enemy.id);
        if (sample) {
          statPoints += sample.delta * 100 * CONFIDENCE_WEIGHT[sample.confidence];
        }
        mechanicalPoints += mechanicalCountersFor(hero, [enemy]).reduce(
          (sum, evidence) => sum + evidence.edge * 0.5,
          0,
        );
      }
    }
    const matchupIndex = clamp(
      50 + (pairCount > 0 ? ((statPoints + mechanicalPoints) / pairCount) * 0.8 : 0),
      0,
      100,
    );
    let synergyPoints = 0;
    let synergyPairs = 0;
    for (let i = 0; i < heroes.length; i += 1) {
      for (let j = i + 1; j < heroes.length; j += 1) {
        const evidence = synergiesFor(heroes[i], [heroes[j]]);
        synergyPoints += evidence.reduce((sum, item) => sum + item.edge, 0);
        synergyPairs += 1;
      }
    }
    // Completed curated combos credit every other surface (candidate, ban,
    // team analysis); the advantage index must see them too, as one extra
    // pair-equivalent per combo.
    const comboPoints = combosFor(heroes).reduce((sum, item) => sum + item.edge, 0);
    const synergyIndex = clamp(
      50 + (synergyPairs > 0 ? (synergyPoints + comboPoints) / synergyPairs : 0) * 1.8,
      0,
      100,
    );
    const rawIndex = compScore * 0.45 + matchupIndex * 0.35 + synergyIndex * 0.2;
    // Against an empty 0-hero opponent, a partial lineup must never score below
    // the empty side on coverage alone (e.g. a solo low-coverage carry like
    // Phantom Assassin). When enemies are on the board, keep the raw index so
    // adding a 5th hero does not create a discontinuous drop from a 50 floor.
    return Math.round(enemies.length === 0 ? clamp(rawIndex, 50, 100) : clamp(rawIndex, 0, 100));
  };
  const radiant = indexFor(radiantHeroes, direHeroes);
  const dire = indexFor(direHeroes, radiantHeroes);
  const diff = radiant - dire;
  const leader = Math.abs(diff) < 3 ? 'even' : diff > 0 ? 'radiant' : 'dire';
  return {
    radiant,
    dire,
    leader,
    label: leader === 'even' ? 'Even draft' : `${leader === 'radiant' ? 'Radiant' : 'Dire'} draft edge`,
    complete,
    note: 'Draft Advantage is a heuristic comparison of composition, matchups and synergy. It is not a win probability.',
  };
}

