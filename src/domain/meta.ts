import { HEROES, heroProfile } from '../data/heroes';
import { TOTAL_PUB_PICKS, heroMeta } from '../data/meta';
import { preferredPositionsFor } from './draft';
import { matchesMechanicFilter, type MechanicFilterId } from './rules';
import type { Attribute, Hero, HeroProfile, Position } from './types';

export type MetaView = 'pub' | 'pro';

export interface MetaEntry {
  hero: Hero;
  profile: HeroProfile;
  pubPicks: number;
  pubRate: number | null;
  pubPickShare: number;
  proPicks: number;
  proBans: number;
  proContested: number;
  proRate: number | null;
  primaryPosition: Position;
  positions: Position[];
}

export interface MetaFilterOptions {
  view: MetaView;
  position?: 0 | Position;
  attr?: 'any' | Attribute;
  mechanic?: MechanicFilterId;
  query?: string;
}

export interface MetaHighlights {
  topPubWin: MetaEntry | null;
  mostPickedPub: MetaEntry | null;
  mostContestedPro: MetaEntry | null;
}

const ALL_META_ENTRIES: MetaEntry[] = HEROES.map((hero) => {
  const meta = heroMeta(hero.id);
  const profile = heroProfile(hero);
  const positions = preferredPositionsFor(hero.id);
  const pubPicks = meta?.pubPicks ?? 0;
  const proPicks = meta?.proPicks ?? 0;
  const proBans = meta?.proBans ?? 0;
  return {
    hero,
    profile,
    pubPicks,
    pubRate: meta?.pubRate ?? null,
    pubPickShare: TOTAL_PUB_PICKS > 0 ? (pubPicks / TOTAL_PUB_PICKS) * 100 : 0,
    proPicks,
    proBans,
    proContested: proPicks + proBans,
    proRate: meta?.proRate ?? null,
    primaryPosition: positions[0] ?? 1,
    positions,
  };
});

/**
 * 95% Wilson lower bound for a win rate over `picks` games. Ranking by the
 * lower bound (instead of the raw rate) keeps a 200-pick hero at 60% from
 * outranking a 100k-pick hero at 54% on small-sample noise — the same
 * shrinkage discipline the matchup evidence applies. The raw rate is still
 * what the UI displays.
 */
export function wilsonLowerBound(rate: number | null, picks: number): number {
  if (rate === null || !Number.isFinite(rate) || rate < 0 || rate > 1 || !Number.isFinite(picks) || picks <= 0) {
    return -1;
  }
  const z = 1.96;
  const denom = 1 + (z * z) / picks;
  const centre = (rate + (z * z) / (2 * picks)) / denom;
  const margin = (z * Math.sqrt(Math.max(0, rate * (1 - rate) + (z * z) / (4 * picks)) / picks)) / denom;
  return Math.max(0, centre - margin);
}

/** Rank shipped rolling public and pro aggregates without fabricating item builds or patch isolation. */
export function filterMetaEntries(options: MetaFilterOptions): MetaEntry[] {
  const { view, position = 0, attr = 'any', mechanic = 'any', query = '' } = options;
  const needle = query.trim().toLowerCase();

  return ALL_META_ENTRIES.filter((entry) => {
    if (needle) {
      const haystack = `${entry.hero.name} ${entry.hero.aliases.join(' ')}`.toLowerCase();
      if (!haystack.includes(needle)) return false;
    }
    if (attr !== 'any' && entry.hero.attr !== attr) return false;
    if (position !== 0 && !entry.profile.positions[position]) return false;
    if (!matchesMechanicFilter(entry.profile, mechanic)) return false;
    return true;
  }).sort((a, b) => {
    if (view === 'pro') {
      if (b.proContested !== a.proContested) return b.proContested - a.proContested;
      const rateDiff = (b.proRate ?? -1) - (a.proRate ?? -1);
      if (rateDiff !== 0) return rateDiff;
      if (b.pubPicks !== a.pubPicks) return b.pubPicks - a.pubPicks;
      return a.hero.name.localeCompare(b.hero.name);
    }
    const boundA = wilsonLowerBound(a.pubRate, a.pubPicks);
    const boundB = wilsonLowerBound(b.pubRate, b.pubPicks);
    if (boundB !== boundA) return boundB - boundA;
    if (b.pubPicks !== a.pubPicks) return b.pubPicks - a.pubPicks;
    return a.hero.name.localeCompare(b.hero.name);
  });
}

export function metaHighlights(): MetaHighlights {
  // Keep the >=5,000-pick floor, and rank inside it by the same Wilson lower
  // bound as the main list so the highlight agrees with the #1 row.
  // Same deterministic tie-breaks as the filtered list (picks, then name) so
  // a highlight can never disagree with the #1 row on an exact tie.
  const topPubWin =
    [...ALL_META_ENTRIES]
      .filter((entry) => entry.pubRate !== null && entry.pubPicks >= 5000)
      .sort(
        (a, b) =>
          wilsonLowerBound(b.pubRate, b.pubPicks) - wilsonLowerBound(a.pubRate, a.pubPicks) ||
          b.pubPicks - a.pubPicks ||
          a.hero.name.localeCompare(b.hero.name),
      )[0] ?? null;

  const mostPickedPub =
    [...ALL_META_ENTRIES].sort(
      (a, b) => b.pubPicks - a.pubPicks || a.hero.name.localeCompare(b.hero.name),
    )[0] ?? null;

  const mostContestedPro =
    [...ALL_META_ENTRIES].sort(
      (a, b) => b.proContested - a.proContested || a.hero.name.localeCompare(b.hero.name),
    )[0] ?? null;

  return { topPubWin, mostPickedPub, mostContestedPro };
}
