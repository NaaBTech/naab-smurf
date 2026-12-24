import heroesJson from './generated/heroes.json';
import { HERO_PROFILES, PROFILE_FALLBACK } from './heroProfiles';
import type { Hero, HeroProfile } from '../domain/types';

/**
 * Hero metadata and editorial profiles only.
 *
 * Draft state validation needs the roster, but not the 176 kB matchup table or
 * the analysis engine. Importing from this module keeps those out of the first
 * route's JavaScript.
 */
export const HEROES = heroesJson as Hero[];
export const HERO_BY_ID = new Map<number, Hero>(HEROES.map((hero) => [hero.id, hero]));
export const HERO_BY_SLUG = new Map<string, Hero>(HEROES.map((hero) => [hero.slug, hero]));

export function heroProfile(hero: Hero): HeroProfile {
  return Object.hasOwn(HERO_PROFILES, hero.slug) ? HERO_PROFILES[hero.slug] : PROFILE_FALLBACK;
}
