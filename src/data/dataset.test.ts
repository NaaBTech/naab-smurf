import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import matchupsJson from './generated/matchups.json';
import metaJson from './generated/meta.json';
import { HEROES } from './heroes';
import { HERO_PROFILES } from './heroProfiles';
import { DATASET } from './dataset';
import type { MetaRow } from '../domain/types';

type DirectionalMatchup = [opponentId: number, games: number, wins: number];
const matchups = matchupsJson as unknown as Record<string, DirectionalMatchup[]>;
const meta = metaJson as MetaRow[];
const ids = new Set(HEROES.map((hero) => hero.id));

/**
 * The generated files are the app's only data source. These checks run against
 * the shipped files (not the fetch cache) so a bad rebuild fails the suite
 * instead of silently producing broken joins in the UI.
 */
describe('generated dataset integrity', () => {
  it('has one uniquely identified hero per record', () => {
    expect(HEROES).toHaveLength(DATASET.heroCount);
    expect(ids.size).toBe(HEROES.length);
    expect(new Set(HEROES.map((hero) => hero.slug)).size).toBe(HEROES.length);
    expect(new Set(HEROES.map((hero) => hero.name)).size).toBe(HEROES.length);
    expect(HEROES.filter((hero) => hero.cmEnabled)).toHaveLength(DATASET.cmHeroCount);
  });

  it('ships editorial profiles for exactly the roster slugs (no orphans, no gaps)', () => {
    expect(new Set(Object.keys(HERO_PROFILES))).toEqual(new Set(HEROES.map((hero) => hero.slug)));
  });

  it('ships the portrait and icon referenced by every hero', () => {
    for (const hero of HEROES) {
      expect(existsSync(`public/${hero.portrait}`), `${hero.slug} portrait`).toBe(true);
      expect(existsSync(`public/${hero.icon}`), `${hero.slug} icon`).toBe(true);
    }
  });

  it('keeps every matchup direction valid and mirrored by its reverse', () => {
    let directions = 0;
    let games = 0;
    let largePairs = 0;
    for (const [heroId, rows] of Object.entries(matchups)) {
      expect(ids.has(Number(heroId)), `unknown hero ${heroId}`).toBe(true);
      for (const [opponentId, count, wins] of rows) {
        directions += 1;
        games += count;
        if (count >= 50) largePairs += 1;
        expect(ids.has(opponentId), `unknown opponent ${opponentId}`).toBe(true);
        expect(opponentId).not.toBe(Number(heroId));
        expect(Number.isInteger(count) && count > 0, `games for ${heroId} vs ${opponentId}`).toBe(true);
        expect(wins).toBeGreaterThanOrEqual(0);
        expect(wins).toBeLessThanOrEqual(count);

        // A parsed match appears in both directional rows, so the reverse row
        // must carry the same game count and the complementary win count.
        const reverse = (matchups[String(opponentId)] ?? []).find(
          (entry) => entry[0] === Number(heroId),
        );
        expect(reverse, `missing reverse row ${opponentId} vs ${heroId}`).toBeDefined();
        expect(reverse![1], `game count ${heroId}/${opponentId}`).toBe(count);
        expect(reverse![2] + wins, `wins ${heroId}/${opponentId}`).toBe(count);
      }
    }
    expect(directions).toBe(DATASET.matchupDirections);
    expect(games).toBe(DATASET.totalMatchupGames);
    expect(largePairs).toBe(DATASET.pairsWith50Games);
    expect(Object.keys(matchups)).toHaveLength(DATASET.matchupTables);
    expect(new Set(Object.keys(matchups).map(Number))).toEqual(ids);
  });

  it('keeps hero-level meta rows consistent with their counts', () => {
    expect(meta).toHaveLength(HEROES.length);
    for (const row of meta) {
      expect(ids.has(row.id), `unknown meta hero ${row.id}`).toBe(true);
      expect(row.pubPicks).toBeGreaterThanOrEqual(row.pubWins);
      expect(row.proPicks).toBeGreaterThanOrEqual(row.proWins);
      // A rate is only shipped once the provider sample is large enough
      // (200 public picks, 20 pro picks); below that the row is explicitly null.
      if (row.pubPicks >= 200) {
        expect(row.pubRate).toBeCloseTo(row.pubWins / row.pubPicks, 10);
      } else {
        expect(row.pubRate).toBeNull();
      }
      if (row.proPicks >= 20) {
        expect(row.proRate).toBeCloseTo(row.proWins / row.proPicks, 10);
      } else {
        expect(row.proRate).toBeNull();
      }
    }
  });

  it('has no duplicate matchup opponents per hero and no duplicate meta rows', () => {
    for (const [heroId, rows] of Object.entries(matchups)) {
      const opponents = rows.map(([opponentId]) => opponentId);
      expect(new Set(opponents).size, `duplicate opponent rows for hero ${heroId}`).toBe(opponents.length);
    }
    const metaIds = meta.map((row) => row.id);
    expect(new Set(metaIds).size, 'duplicate meta rows').toBe(metaIds.length);
  });

  it('keeps every hero searchable, identifiable and mechanically described', () => {
    for (const hero of HEROES) {
      expect(hero.portrait, hero.slug).toContain(`/${hero.slug}.png`);
      expect(hero.icon, hero.slug).toContain(`/${hero.slug}.png`);
      expect(hero.aliases.length, hero.slug).toBeGreaterThan(0);
      expect(hero.aliases.map((alias) => alias.toLowerCase()), hero.slug).toContain(
        hero.slug.replace(/_/g, ' '),
      );
      expect(hero.abilities.length, hero.slug).toBeGreaterThan(3);
    }
  });
});
