import abilitiesJson from './generated/abilities.json';

export interface AbilityAsset {
  name: string;
  icon: string;
}

const ABILITIES = abilitiesJson as Record<string, AbilityAsset>;

export function normalizeAbilityKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function abilityAsset(name: string, heroSlugs?: string[]): AbilityAsset | null {
  const key = normalizeAbilityKey(name);
  // Shared display names (Blink: Anti-Mage/Queen of Pain, Hex: Lion/Shadow
  // Shaman) carry owner-qualified entries (`blink@queenofpain`); when the
  // owning hero is known, its icon wins over the plain-name default.
  for (const slug of heroSlugs ?? []) {
    const ownerKey = `${key}@${slug}`;
    if (Object.hasOwn(ABILITIES, ownerKey)) return ABILITIES[ownerKey];
  }
  // hasOwn: 'constructor'/'toString' must not resolve via the prototype chain.
  return Object.hasOwn(ABILITIES, key) ? ABILITIES[key] : null;
}

export function abilityIcon(name: string, heroSlugs?: string[]): string | null {
  return abilityAsset(name, heroSlugs)?.icon ?? null;
}

export function splitAbilityNames(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(/\s*(?:\+|·)\s*/)
    .map((part) => part.trim())
    .filter(Boolean);
}
