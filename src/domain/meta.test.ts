import { describe, expect, it } from 'vitest';
import { filterMetaEntries, metaHighlights, wilsonLowerBound } from './meta';

describe('meta domain', () => {
  it('ranks public meta rows by Wilson lower bound (sample-aware) and preserves all 128 heroes', () => {
    const rows = filterMetaEntries({ view: 'pub' });
    expect(rows).toHaveLength(128);
    const rated = rows.filter((row) => row.pubRate !== null);
    expect(rated.length).toBeGreaterThan(100);
    // Not raw-rate order: a small-sample hero must not outrank a proven one.
    for (let i = 1; i < rated.length; i += 1) {
      const prev = wilsonLowerBound(rated[i - 1].pubRate, rated[i - 1].pubPicks);
      const curr = wilsonLowerBound(rated[i].pubRate, rated[i].pubPicks);
      expect(prev).toBeGreaterThanOrEqual(curr);
    }
    // The lower bound of a high-volume hero beats an equal raw rate at low volume.
    expect(wilsonLowerBound(0.54, 100_000)).toBeGreaterThan(wilsonLowerBound(0.54, 201));
    expect(wilsonLowerBound(0.6, 201)).toBeLessThan(wilsonLowerBound(0.54, 100_000));
    expect(wilsonLowerBound(null, 1000)).toBe(-1);
    expect(wilsonLowerBound(-0.1, 1000)).toBe(-1);
    expect(wilsonLowerBound(1.2, 1000)).toBe(-1);
  });

  it('ranks pro contested rows by picks + bans and filters by position and attribute', () => {
    const pos3Str = filterMetaEntries({ view: 'pro', position: 3, attr: 'str' });
    expect(pos3Str.length).toBeGreaterThan(5);
    for (let i = 0; i < pos3Str.length; i += 1) {
      expect(pos3Str[i].hero.attr).toBe('str');
      expect(pos3Str[i].profile.positions[3]).toBeGreaterThan(0);
      if (i > 0) {
        expect(pos3Str[i - 1].proContested).toBeGreaterThanOrEqual(pos3Str[i].proContested);
      }
    }
  });

  it('matches hero aliases when searching and exposes grounded highlights', () => {
    const matches = filterMetaEntries({ view: 'pub', query: 'rattletrap' });
    expect(matches.some((entry) => entry.hero.slug === 'rattletrap')).toBe(true);

    const highlights = metaHighlights();
    expect(highlights.topPubWin?.pubPicks).toBeGreaterThanOrEqual(5000);
    expect(highlights.mostPickedPub?.pubPicks).toBeGreaterThan(0);
    expect(highlights.mostContestedPro?.proContested).toBeGreaterThan(0);
    // The highlight must agree with the filtered list's first >=5k-pick row
    // (same Wilson ranking and the same deterministic tie-breaks).
    const firstEligible = filterMetaEntries({ view: 'pub' }).find(
      (entry) => entry.pubRate !== null && entry.pubPicks >= 5000,
    );
    expect(highlights.topPubWin?.hero.id).toBe(firstEligible?.hero.id);
  });

  it('filters heroes by mechanic capability without breaking sort order', () => {
    const silences = filterMetaEntries({ view: 'pub', mechanic: 'silence' });
    expect(silences.length).toBeGreaterThanOrEqual(5);
    expect(silences.some((entry) => entry.hero.slug === 'silencer')).toBe(true);
    expect(silences.some((entry) => entry.hero.slug === 'disruptor')).toBe(true);
    expect(silences.some((entry) => entry.hero.slug === 'antimage')).toBe(false);

    const breaks = filterMetaEntries({ view: 'pub', mechanic: 'break' });
    expect(breaks.some((entry) => entry.hero.slug === 'doom_bringer')).toBe(true);
    expect(breaks.some((entry) => entry.hero.slug === 'viper')).toBe(true);
    expect(breaks.some((entry) => entry.hero.slug === 'hoodwink')).toBe(true);

    const bkb = filterMetaEntries({ view: 'pub', mechanic: 'bkbPierce' });
    expect(bkb.length).toBeGreaterThanOrEqual(10);
    expect(bkb.some((entry) => entry.hero.slug === 'bane')).toBe(true);

    const reveals = filterMetaEntries({ view: 'pub', mechanic: 'detection' });
    expect(reveals.some((entry) => entry.hero.slug === 'zuus')).toBe(true);
  });
});
