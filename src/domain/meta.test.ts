import { describe, expect, it, vi } from 'vitest';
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
    expect(highlights.topPubWin?.pubPicks).toBeGreaterThan(0);
    expect(highlights.mostPickedPub?.pubPicks).toBeGreaterThan(0);
    expect(highlights.mostContestedPro?.proContested).toBeGreaterThan(0);
    // Each highlight is exactly the head of its ranked list (same comparator,
    // no extra floor or weaker tie-breaks).
    expect(highlights.topPubWin?.hero.id).toBe(filterMetaEntries({ view: 'pub' })[0]?.hero.id);
    expect(highlights.mostContestedPro?.hero.id).toBe(filterMetaEntries({ view: 'pro' })[0]?.hero.id);
    const pubRows = filterMetaEntries({ view: 'pub' });
    expect(highlights.mostPickedPub?.pubPicks).toBe(Math.max(...pubRows.map((entry) => entry.pubPicks)));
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

  it('keeps highlights on the list head for synthetic floor and pro-tie cases', async () => {
    // Aaron: pub list head by Wilson bound despite only 4,000 picks (below
    // the old 5,000 highlight floor), and tied on pro contested (100) with
    // Zed but behind on pro rate. Zed must win the pro highlight via the
    // list's rate tie-break, not lose it to Aaron's earlier name.
    const heroes = [
      { id: 1, slug: 'aaron', name: 'Aaron', aliases: ['Aaron'], attr: 'str' },
      { id: 2, slug: 'zed', name: 'Zed', aliases: ['Zed'], attr: 'agi' },
      { id: 3, slug: 'mid', name: 'Mid', aliases: ['Mid'], attr: 'int' },
    ];
    const rows: Record<number, unknown> = {
      1: { pubPicks: 4000, pubRate: 0.7, proPicks: 50, proBans: 50, proRate: 0.4 },
      2: { pubPicks: 300_000, pubRate: 0.5, proPicks: 60, proBans: 40, proRate: 0.6 },
      3: { pubPicks: 100_000, pubRate: 0.54, proPicks: 45, proBans: 45, proRate: 0.9 },
    };
    vi.doMock('../data/heroes', () => ({
      HEROES: heroes,
      heroProfile: () => ({ positions: { 1: 1, 2: 0, 3: 0, 4: 0, 5: 0 } }),
    }));
    vi.doMock('../data/meta', () => ({
      TOTAL_PUB_PICKS: 404_000,
      heroMeta: (id: number) => rows[id],
    }));
    vi.doMock('./draft', () => ({ preferredPositionsFor: () => [1] }));
    vi.doMock('./rules', () => ({ matchesMechanicFilter: () => true }));
    try {
      vi.resetModules();
      const synthetic = await import('./meta');
      const highlights = synthetic.metaHighlights();
      expect(synthetic.filterMetaEntries({ view: 'pub' })[0]?.hero.name).toBe('Aaron');
      expect(highlights.topPubWin?.hero.name).toBe('Aaron');
      expect(highlights.topPubWin?.pubPicks).toBeLessThan(5000);
      expect(synthetic.filterMetaEntries({ view: 'pro' })[0]?.hero.name).toBe('Zed');
      expect(highlights.mostContestedPro?.hero.name).toBe('Zed');
      expect(highlights.mostPickedPub?.hero.name).toBe('Zed');
    } finally {
      vi.doUnmock('../data/heroes');
      vi.doUnmock('../data/meta');
      vi.doUnmock('./draft');
      vi.doUnmock('./rules');
      vi.resetModules();
    }
  });
});
