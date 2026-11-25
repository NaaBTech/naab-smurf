import matchupsJson from './generated/matchups.json';
import metaJson from './generated/meta.json';
import { HEROES, HERO_BY_ID, HERO_BY_SLUG, heroProfile } from './heroes';
import { DATASET } from './dataset';
import type { DatasetInfo, Hero, HeroProfile, MetaRow } from '../domain/types';

export { HEROES, HERO_BY_ID, HERO_BY_SLUG, DATASET, heroProfile };
export const META = metaJson as MetaRow[];

type DirectionalMatchup = [opponentId: number, games: number, wins: number];
const rawMatchups = matchupsJson as unknown as Record<string, DirectionalMatchup[]>;

export const META_BY_ID = new Map<number, MetaRow>(META.map((row) => [row.id, row]));
export const MATCHUPS_BY_HERO = new Map<number, Map<number, { games: number; wins: number }>>(
  Object.entries(rawMatchups).map(([heroId, rows]) => [
    Number(heroId),
    new Map(rows.map(([opponentId, games, wins]) => [opponentId, { games, wins }])),
  ]),
);

export const TOTAL_PUB_PICKS = META.reduce((sum, row) => sum + row.pubPicks, 0);

export type { DatasetInfo, Hero, HeroProfile, MetaRow };

export function matchupRecord(heroId: number, opponentId: number) {
  return MATCHUPS_BY_HERO.get(heroId)?.get(opponentId);
}

export function heroMeta(heroId: number) {
  return META_BY_ID.get(heroId);
}

