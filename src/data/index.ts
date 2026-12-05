import matchupsJson from './generated/matchups.json';
import { HEROES, HERO_BY_ID, HERO_BY_SLUG, heroProfile } from './heroes';
import { META, META_BY_ID, TOTAL_PUB_PICKS, heroMeta } from './meta';
import { DATASET } from './dataset';
import type { DatasetInfo, Hero, HeroProfile, MetaRow } from '../domain/types';

export { HEROES, HERO_BY_ID, HERO_BY_SLUG, DATASET, heroProfile, META, META_BY_ID, TOTAL_PUB_PICKS, heroMeta };
export { abilityAsset, abilityIcon, splitAbilityNames } from './abilities';

type DirectionalMatchup = [opponentId: number, games: number, wins: number];
const rawMatchups = matchupsJson as unknown as Record<string, DirectionalMatchup[]>;

export const MATCHUPS_BY_HERO = new Map<number, Map<number, { games: number; wins: number }>>(
  Object.entries(rawMatchups).map(([heroId, rows]) => [
    Number(heroId),
    new Map(rows.map(([opponentId, games, wins]) => [opponentId, { games, wins }])),
  ]),
);

export type { DatasetInfo, Hero, HeroProfile, MetaRow };

export function matchupRecord(heroId: number, opponentId: number) {
  return MATCHUPS_BY_HERO.get(heroId)?.get(opponentId);
}

