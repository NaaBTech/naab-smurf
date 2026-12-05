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
    const rateA = a.pubRate ?? -1;
    const rateB = b.pubRate ?? -1;
    if (rateB !== rateA) return rateB - rateA;
    if (b.pubPicks !== a.pubPicks) return b.pubPicks - a.pubPicks;
    return a.hero.name.localeCompare(b.hero.name);
  });
}

export function metaHighlights(): MetaHighlights {
  const topPubWin =
    [...ALL_META_ENTRIES]
      .filter((entry) => entry.pubRate !== null && entry.pubPicks >= 5000)
      .sort((a, b) => (b.pubRate ?? 0) - (a.pubRate ?? 0) || b.pubPicks - a.pubPicks)[0] ?? null;

  const mostPickedPub =
    [...ALL_META_ENTRIES].sort((a, b) => b.pubPicks - a.pubPicks)[0] ?? null;

  const mostContestedPro =
    [...ALL_META_ENTRIES].sort((a, b) => b.proContested - a.proContested)[0] ?? null;

  return { topPubWin, mostPickedPub, mostContestedPro };
}
