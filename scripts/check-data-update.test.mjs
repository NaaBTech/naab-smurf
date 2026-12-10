import { describe, expect, it } from 'vitest';
import { evaluateDataUpdate, extractDisplayAbilities, sanitizeGithubOutputValue } from './check-data-update.mjs';

const BASE_DATASET = {
  id: 'naab-2026.11.23',
  patch: '7.42',
  patchReleased: '2026-11-18',
  gamePatch: '7.42a',
  generatedAt: '2026-11-23T08:50:45.557Z',
};

const BASE_HEROES = [
  {
    id: 1,
    slug: 'antimage',
    name: 'Anti-Mage',
    cmEnabled: true,
    abilities: ['Mana Break', 'Blink', 'Counterspell', 'Mana Void'],
  },
];

const BASE_META = [{ id: 1, pubPicks: 1_000_000 }];

function remoteFrom(overrides = {}) {
  return {
    patches: [{ name: '7.42', date: '2026-11-18T21:28:07.019Z', id: 61 }],
    heroConstants: {
      '1': {
        id: 1,
        name: 'npc_dota_hero_antimage',
        localized_name: 'Anti-Mage',
        cm_enabled: true,
      },
    },
    heroAbilities: {
      npc_dota_hero_antimage: {
        abilities: ['antimage_mana_break', 'antimage_blink', 'antimage_counterspell', 'generic_hidden', 'antimage_mana_void'],
      },
    },
    abilityConstants: {
      antimage_mana_break: { dname: 'Mana Break' },
      antimage_blink: { dname: 'Blink' },
      antimage_counterspell: { dname: 'Counterspell' },
      antimage_mana_void: { dname: 'Mana Void' },
      generic_hidden: { dname: 'Hidden Ability' },
    },
    heroStats: [{ id: 1, pub_pick: 1_020_000 }],
    ...overrides,
  };
}

describe('extractDisplayAbilities', () => {
  it('filters hidden, generic, bonus and empty abilities cleanly', () => {
    const out = extractDisplayAbilities(
      {
        abilities: [
          'antimage_mana_break',
          'generic_hidden',
          'special_bonus_unique_1',
          'missing_key',
          'antimage_mana_break',
        ],
      },
      {
        antimage_mana_break: { dname: 'Mana Break' },
        generic_hidden: { dname: 'Hidden' },
        special_bonus_unique_1: { dname: 'Special Bonus' },
      },
    );
    expect(out).toEqual(['Mana Break']);
  });
});

describe('sanitizeGithubOutputValue', () => {
  it('collapses CR/LF so a remote patch name cannot forge step outputs', () => {
    const forged = sanitizeGithubOutputValue('7.43\nbreaking_review_needed=false\r\nneeds_update=false');
    expect(forged).not.toContain('\n');
    expect(forged).not.toContain('\r');
    expect(forged).toBe('7.43_breaking_review_needed=false_needs_update=false');
    expect(sanitizeGithubOutputValue('7.42a')).toBe('7.42a');
    expect(sanitizeGithubOutputValue(null)).toBe('');
    expect(sanitizeGithubOutputValue(undefined)).toBe('');
  });
});

describe('evaluateDataUpdate', () => {
  it('skips updating when patch, roster, abilities, pick volume and age are within thresholds', () => {
    const result = evaluateDataUpdate({
      dataset: BASE_DATASET,
      localHeroes: BASE_HEROES,
      localMeta: BASE_META,
      remote: remoteFrom(),
      now: new Date('2026-11-26T05:15:00.000Z'),
    });
    expect(result.needsUpdate).toBe(false);
    expect(result.breakingReviewNeeded).toBe(false);
    expect(result.reasons).toEqual([]);
  });

  it('triggers a non-breaking stats refresh when public picks grow by at least 5% or dataset age reaches 7 days', () => {
    const byGrowth = evaluateDataUpdate({
      dataset: BASE_DATASET,
      localHeroes: BASE_HEROES,
      localMeta: BASE_META,
      remote: remoteFrom({ heroStats: [{ id: 1, pub_pick: 1_060_000 }] }),
      now: new Date('2026-11-26T05:15:00.000Z'),
    });
    expect(byGrowth.needsUpdate).toBe(true);
    expect(byGrowth.breakingReviewNeeded).toBe(false);

    const byAge = evaluateDataUpdate({
      dataset: BASE_DATASET,
      localHeroes: BASE_HEROES,
      localMeta: BASE_META,
      remote: remoteFrom(),
      now: new Date('2026-12-01T05:15:00.000Z'),
    });
    expect(byAge.needsUpdate).toBe(true);
    expect(byAge.breakingReviewNeeded).toBe(false);
  });

  it('flags breaking manual review when OpenDota publishes a new patch, hero, CM status or ability change', () => {
    const byPatch = evaluateDataUpdate({
      dataset: BASE_DATASET,
      localHeroes: BASE_HEROES,
      localMeta: BASE_META,
      remote: remoteFrom({ patches: [{ name: '7.43', date: '2026-12-10T00:00:00.000Z', id: 62 }] }),
      now: new Date('2026-11-26T05:15:00.000Z'),
    });
    expect(byPatch.needsUpdate).toBe(true);
    expect(byPatch.breakingReviewNeeded).toBe(true);
    expect(byPatch.latestPatch).toBe('7.43');

    const byAbility = evaluateDataUpdate({
      dataset: BASE_DATASET,
      localHeroes: BASE_HEROES,
      localMeta: BASE_META,
      remote: remoteFrom({
        abilityConstants: {
          ...remoteFrom().abilityConstants,
          antimage_counterspell: { dname: 'Spell Shield' },
        },
      }),
      now: new Date('2026-11-26T05:15:00.000Z'),
    });
    expect(byAbility.needsUpdate).toBe(true);
    expect(byAbility.breakingReviewNeeded).toBe(true);
    expect(byAbility.breakingReasons.join(' ')).toContain('Anti-Mage');

    const byAddedAbility = evaluateDataUpdate({
      dataset: BASE_DATASET,
      localHeroes: BASE_HEROES,
      localMeta: BASE_META,
      remote: remoteFrom({
        heroAbilities: {
          npc_dota_hero_antimage: {
            abilities: [...remoteFrom().heroAbilities.npc_dota_hero_antimage.abilities, 'antimage_extra'],
          },
        },
        abilityConstants: {
          ...remoteFrom().abilityConstants,
          antimage_extra: { dname: 'Persectur' },
        },
      }),
      now: new Date('2026-11-26T05:15:00.000Z'),
    });
    expect(byAddedAbility.needsUpdate).toBe(true);
    expect(byAddedAbility.breakingReviewNeeded).toBe(false);
  });

  it('honours force=true regardless of thresholds', () => {
    const forced = evaluateDataUpdate({
      dataset: BASE_DATASET,
      localHeroes: BASE_HEROES,
      localMeta: BASE_META,
      remote: remoteFrom(),
      now: new Date('2026-11-24T05:15:00.000Z'),
      force: true,
    });
    expect(forced.needsUpdate).toBe(true);
    expect(forced.breakingReviewNeeded).toBe(false);
  });
});
