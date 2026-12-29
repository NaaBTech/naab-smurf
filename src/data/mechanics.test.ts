import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HEROES, HERO_BY_SLUG } from './heroes';
import { abilityIcon } from './abilities';
import { HERO_PROFILES } from './heroProfiles';
import {
  CURATED_COMBOS,
  CURATED_SYNERGIES,
  FRICTIONS,
  MECHANICAL_COUNTERS,
  MECHANICS_META,
} from './mechanics';
import { DATASET } from './dataset';

const normalize = (value: string) =>
  value
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

function kitHas(slug: string, ability: string): boolean {
  const hero = HERO_BY_SLUG.get(slug);
  if (!hero) return false;
  const name = normalize(ability);
  // No name-based exemptions: Sun Strike / Raven's Veil are in the shipped
  // kits, and an exemption for every hero would mask a wrong-hero citation.
  return hero.abilities.some((entry) => normalize(entry) === name);
}

describe('dataset metadata', () => {
  it('separates the statistical patch from the verified game version', () => {
    expect(DATASET.id).toMatch(/^naab-/);
    expect(DATASET.datasetVersion).toBe(DATASET.id);
    expect(DATASET.patch).toBe('7.42');
    expect(DATASET.patchReleased).toBe('2026-11-18');
    expect(DATASET.gamePatch).toBe('7.42a');
    // 7.42a shipped 2026-11-24; roster/mechanics were re-verified after Bex's 2026-12-09 release.
    expect(DATASET.gamePatchReleased).toBe('2026-11-24');
    expect(DATASET.patchVerifiedAt).toBe('2026-12-10');
    expect(new Date(DATASET.gamePatchReleased).getTime()).toBeLessThan(
      new Date(DATASET.patchVerifiedAt).getTime(),
    );
    expect(DATASET.patchNotesUrl).toContain('/7.42a');
    expect(DATASET.lastUpdated).toBe(DATASET.generatedAt);
    expect(DATASET.patchAlignment).toMatch(/not patch-filtered/i);
    expect(DATASET.attribution).toContain('NaaB Smurf');
    expect(DATASET.attribution).not.toMatch(/\bSMURF\b/);
    expect(DATASET.evidenceClasses.map((entry) => entry.id)).toEqual([
      'statistical',
      'curated',
      'mechanical',
    ]);
    expect(DATASET.limitations.length).toBeGreaterThan(0);
  });

  it('ships the full current roster with a profile for every hero', () => {
    expect(HEROES).toHaveLength(128);
    expect(HEROES.filter((hero) => hero.cmEnabled)).toHaveLength(DATASET.cmHeroCount);
    for (const hero of HEROES) {
      const profile = HERO_PROFILES[hero.slug];
      expect(profile, `missing profile for ${hero.slug}`).toBeDefined();
      expect(new Set(profile.vulnerabilities).size, `duplicate vulnerability on ${hero.slug}`).toBe(
        profile.vulnerabilities.length,
      );
      const unnamedTraitKeys = profile.traits.filter((tr) => !tr.ability).map((tr) => tr.key);
      expect(new Set(unnamedTraitKeys).size, `duplicate unnamed trait on ${hero.slug}`).toBe(
        unnamedTraitKeys.length,
      );
      for (const trait of profile.traits) {
        if (trait.ability) {
          expect(kitHas(hero.slug, trait.ability), `${hero.slug} :: ${trait.ability}`).toBe(true);
        }
      }
    }
  });
});

describe('curated mechanical layer', () => {
  it('is reviewed against 7.42a', () => {
    expect(MECHANICS_META.patch).toBe('7.42a');
    expect(MECHANICS_META.reviewedAt).toBe('2026-12-10');
    expect(MECHANICS_META.patchNotesUrl).toContain('/7.42a');
  });

  it('only references heroes that exist in the shipped roster', () => {
    const known = new Set(HEROES.map((hero) => hero.slug));
    for (const edge of MECHANICAL_COUNTERS) {
      expect(known.has(edge.from), edge.from).toBe(true);
      expect(known.has(edge.to), edge.to).toBe(true);
    }
    for (const pair of CURATED_SYNERGIES) {
      expect(known.has(pair.a), pair.a).toBe(true);
      expect(known.has(pair.b), pair.b).toBe(true);
    }
    for (const friction of FRICTIONS) {
      expect(known.has(friction.a), friction.a).toBe(true);
      expect(known.has(friction.b), friction.b).toBe(true);
    }
    for (const combo of CURATED_COMBOS) {
      for (const slug of combo.heroes) expect(known.has(slug), slug).toBe(true);
    }
  });

  it('names abilities that exist in the 7.42a hero kits', () => {
    for (const edge of MECHANICAL_COUNTERS) {
      expect(kitHas(edge.from, edge.ability), `${edge.from} :: ${edge.ability}`).toBe(true);
    }
    for (const pair of CURATED_SYNERGIES) {
      for (const ability of pair.ability.split(/\s*\+\s*/)) {
        expect(
          kitHas(pair.a, ability) || kitHas(pair.b, ability),
          `${pair.a}/${pair.b} :: ${ability}`,
        ).toBe(true);
      }
    }
    for (const combo of CURATED_COMBOS) {
      for (const ability of combo.abilities) {
        expect(
          combo.heroes.some((slug) => kitHas(slug, ability)),
          `${combo.name} :: ${ability}`,
        ).toBe(true);
      }
    }
  });

  it('includes the 7.42a Reactive Armor interaction', () => {
    const edge = MECHANICAL_COUNTERS.find(
      (entry) => entry.from === 'shredder' && entry.to === 'phantom_assassin',
    );
    expect(edge?.ability).toBe('Reactive Armor');
    expect(edge?.detail).toMatch(/7\.42a/);
  });

  it('ships an offline icon for every referenced curated and profile ability', () => {
    for (const hero of HEROES) {
      for (const trait of HERO_PROFILES[hero.slug]?.traits ?? []) {
        if (!trait.ability) continue;
        const icon = abilityIcon(trait.ability);
        expect(icon, `${hero.slug} :: ${trait.ability}`).toBeTruthy();
        expect(existsSync(`public/${icon}`), `missing file public/${icon}`).toBe(true);
      }
    }
    for (const edge of MECHANICAL_COUNTERS) {
      const icon = abilityIcon(edge.ability);
      expect(icon, `${edge.from} -> ${edge.to} :: ${edge.ability}`).toBeTruthy();
      expect(existsSync(`public/${icon}`), `missing file public/${icon}`).toBe(true);
    }
    for (const pair of CURATED_SYNERGIES) {
      for (const ability of pair.ability.split(/\s*\+\s*/)) {
        const icon = abilityIcon(ability);
        expect(icon, `${pair.a}/${pair.b} :: ${ability}`).toBeTruthy();
        expect(existsSync(`public/${icon}`), `missing file public/${icon}`).toBe(true);
      }
    }
    for (const combo of CURATED_COMBOS) {
      for (const ability of combo.abilities) {
        const icon = abilityIcon(ability);
        expect(icon, `${combo.name} :: ${ability}`).toBeTruthy();
        expect(existsSync(`public/${icon}`), `missing file public/${icon}`).toBe(true);
      }
    }
  });

  it('resolves shared ability names to the owning hero icon', () => {
    expect(abilityIcon('Blink')).toContain('antimage');
    expect(abilityIcon('Blink', ['queenofpain'])).toBe('abilities/queenofpain_blink.png');
    expect(abilityIcon('Hex')).toContain('lion');
    expect(abilityIcon('Hex', ['shadow_shaman'])).toBe('abilities/shadow_shaman_voodoo.png');
    expect(existsSync('public/abilities/queenofpain_blink.png')).toBe(true);
    expect(existsSync('public/abilities/shadow_shaman_voodoo.png')).toBe(true);
  });

  it('assigns the buffReliant vulnerability to real profiles', () => {
    const carriers = HEROES.filter((hero) =>
      (HERO_PROFILES[hero.slug]?.vulnerabilities ?? []).includes('buffReliant'),
    ).map((hero) => hero.slug);
    expect(carriers.length).toBeGreaterThanOrEqual(3);
  });

  it('has no duplicate curated edges, pairs, or combo members', () => {
    const edgeKeys = MECHANICAL_COUNTERS.map((edge) => `${edge.from}->${edge.to}`);
    expect(new Set(edgeKeys).size, 'duplicate mechanical counter edge').toBe(edgeKeys.length);

    const pairKeyOf = (a: string, b: string) => [a, b].sort().join(':');
    const synergyKeys = CURATED_SYNERGIES.map((pair) => {
      expect(pair.a, 'synergy pair with identical heroes').not.toBe(pair.b);
      return pairKeyOf(pair.a, pair.b);
    });
    expect(new Set(synergyKeys).size, 'duplicate synergy pair').toBe(synergyKeys.length);

    const frictionKeys = FRICTIONS.map((pair) => {
      expect(pair.a, 'friction pair with identical heroes').not.toBe(pair.b);
      return pairKeyOf(pair.a, pair.b);
    });
    expect(new Set(frictionKeys).size, 'duplicate friction pair').toBe(frictionKeys.length);

    for (const combo of CURATED_COMBOS) {
      expect(new Set(combo.heroes).size, `duplicate hero in combo ${combo.name}`).toBe(combo.heroes.length);
      expect(combo.heroes.length, `combo ${combo.name} must involve at least two heroes`).toBeGreaterThanOrEqual(2);
    }
  });

  it('resolves Clockwerk under the provider slug', () => {
    expect(HERO_BY_SLUG.get('clockwerk')).toBeUndefined();
    expect(HERO_BY_SLUG.get('rattletrap')?.name).toBe('Clockwerk');
    expect(MECHANICAL_COUNTERS.filter((edge) => edge.from === 'rattletrap')).toHaveLength(2);
  });
});
