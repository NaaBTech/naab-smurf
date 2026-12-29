// Shared domain vocabulary. This module deliberately has no React dependency.
export type Side = 'radiant' | 'dire';
export type TeamKey = 'first' | 'second';
export type Position = 1 | 2 | 3 | 4 | 5;
export type DraftMode = 'captains' | 'quick' | 'allpick';
export type ActionKind = 'pick' | 'ban';

export interface LabSeed {
  allySlug?: string;
  partnerSlug?: string;
  enemySlug?: string;
}

export type Attribute = 'str' | 'agi' | 'int' | 'all';
export type Capability =
  | 'initiation'
  | 'counterInitiation'
  | 'reliableDisable'
  | 'softDisable'
  | 'silence'
  | 'break'
  | 'dispel'
  | 'bkbPierce'
  | 'save'
  | 'heal'
  | 'sustain'
  | 'burstMagic'
  | 'burstPhysical'
  | 'sustainedPhysical'
  | 'teamfight'
  | 'waveClear'
  | 'towerPressure'
  | 'roshan'
  | 'catch'
  | 'mobility'
  | 'global'
  | 'illusions'
  | 'summons'
  | 'invisibility'
  | 'detection'
  | 'antiHeal'
  | 'manaBurn'
  | 'scaling'
  | 'lanePresence'
  | 'frontline'
  | 'kite'
  | 'buff'
  | 'aura'
  | 'splitPush';

export type Vulnerability =
  | 'spellReliant'
  | 'passiveReliant'
  | 'mobilityReliant'
  | 'healReliant'
  | 'illusionReliant'
  | 'summonReliant'
  | 'manaReliant'
  | 'invisReliant'
  | 'channelReliant'
  | 'buffReliant'
  | 'kitable'
  | 'singleTarget'
  | 'greedyTiming';

export interface Trait {
  key: Capability;
  strength: 1 | 2 | 3;
  ability?: string;
  note?: string;
}

export interface HeroProfile {
  /** Canonical position affinities. 1 = strongest; omit unsupported roles. */
  positions: Partial<Record<Position, number>>;
  lanes: Partial<Record<'safe' | 'mid' | 'off' | 'jungle' | 'roam', number>>;
  damage: 'physical' | 'magical' | 'mixed';
  traits: Trait[];
  vulnerabilities: Vulnerability[];
  /** Short editorial read used in hero cards and explanations. */
  identity: string;
}

export interface Hero {
  id: number;
  slug: string;
  name: string;
  attr: Attribute;
  attack: 'Melee' | 'Ranged';
  roles: string[];
  cmEnabled: boolean;
  portrait: string;
  icon: string;
  aliases: string[];
  abilities: string[];
}

export interface MetaRow {
  id: number;
  pubPicks: number;
  pubWins: number;
  pubRate: number | null;
  proPicks: number;
  proWins: number;
  proRate: number | null;
  proBans: number;
}

export interface EvidenceClass {
  id: 'statistical' | 'curated' | 'mechanical';
  label: string;
  detail: string;
}

export interface DatasetInfo {
  id: string;
  datasetVersion: string;
  lastUpdated: string;
  patch: string;
  patchReleased: string;
  gamePatch: string;
  gamePatchReleased: string;
  patchVerifiedAt: string;
  patchNotesUrl: string;
  patchAlignment: string;
  generatedAt: string;
  sourceRetrievedAt: string;
  provider: string;
  providerUrl: string;
  sourceUrls: Record<string, string>;
  rankScope: string;
  population: string;
  matchupWindow: string;
  metaPopulation: string;
  metaCaveat: string;
  proPopulation: string;
  heroCount: number;
  cmHeroCount: number;
  matchupTables: number;
  matchupDirections: number;
  totalMatchupGames: number;
  pairsWith50Games: number;
  evidenceClasses: EvidenceClass[];
  limitations: string[];
  attribution: string;
}

export type Confidence = 'strong' | 'moderate' | 'limited' | 'insufficient';

export interface CounterEvidence {
  kind: 'statistical' | 'mechanical';
  label: string;
  detail: string;
  /** Positive means the candidate is favoured. */
  edge: number;
  confidence: Confidence;
  games?: number;
  winRate?: number;
  low?: number;
  high?: number;
  ability?: string;
  /** Owning hero slug(s) for shared ability names (Blink, Hex). */
  abilityHeroSlugs?: string[];
}

export interface SynergyEvidence {
  kind: 'mechanical' | 'compositional' | 'curated';
  label: string;
  detail: string;
  edge: number;
  ability?: string;
  abilityHeroSlugs?: string[];
  combo?: string;
  /** Structured combo membership; `combo` is only the display string. */
  comboHeroes?: Hero[];
  execution?: string;
  risk?: string;
}

export interface AntiSynergyFinding {
  label: string;
  detail: string;
  severity: 'high' | 'medium' | 'low';
  compensation: string;
}

export interface CompositionScore {
  key: string;
  label: string;
  value: number;
  contributors: string[];
  note: string;
}

export interface TeamComposition {
  side: Side;
  heroes: Hero[];
  dimensions: CompositionScore[];
  identities: string[];
  needs: string[];
  antiSynergy: AntiSynergyFinding[];
  damageMix: { physical: number; magical: number; mixed: number };
}

export interface RecommendationReason {
  kind:
    | 'matchup'
    | 'mechanical'
    | 'synergy'
    | 'antiSynergy'
    | 'role'
    | 'lane'
    | 'composition'
    | 'meta'
    | 'data';
  text: string;
  weight: number;
  ability?: string;
  abilityHeroSlugs?: string[];
  /** Context warnings (bracket/patch) always shown, never sliced away. */
  pinned?: boolean;
  evidence?: 'statistical' | 'modelled' | 'curated';
  confidence?: Confidence;
}

export interface HeroRecommendation {
  hero: Hero;
  score: number;
  category: 'strong' | 'solid' | 'situational' | 'weak';
  suggestedPositions: Position[];
  primaryPosition: Position;
  reasons: RecommendationReason[];
  mainReason: string;
  counters: CounterEvidence[];
  synergies: SynergyEvidence[];
  confidence: Confidence;
  evidenceSummary: string;
  sampleGames: number;
  /** True when the score is based on very few observations. */
  partial: boolean;
}

export interface BanRecommendation {
  hero: Hero;
  score: number;
  reasons: RecommendationReason[];
  threatTo: Hero[];
  confidence: Confidence;
}

export interface LaneOutlook {
  side: Side;
  lane: 'safe' | 'mid' | 'off';
  own: Hero[];
  enemy: Hero[];
  score: number;
  label: string;
  notes: string[];
}

export interface TeamAnalysis {
  composition: TeamComposition;
  counters: Array<{ hero: Hero; evidence: CounterEvidence[] }>;
  synergies: Array<{ heroes: Hero[]; evidence: SynergyEvidence[] }>;
  lanes: LaneOutlook[];
  openPositions: Position[];
}

export interface DraftAdvantage {
  radiant: number;
  dire: number;
  leader: Side | 'even';
  label: string;
  complete: boolean;
  note: string;
}
