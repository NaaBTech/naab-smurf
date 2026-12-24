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

export function abilityAsset(name: string): AbilityAsset | null {
  const key = normalizeAbilityKey(name);
  // hasOwn: 'constructor'/'toString' must not resolve via the prototype chain.
  return Object.hasOwn(ABILITIES, key) ? ABILITIES[key] : null;
}

export function abilityIcon(name: string): string | null {
  return abilityAsset(name)?.icon ?? null;
}

export function splitAbilityNames(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(/\s*(?:\+|·)\s*/)
    .map((part) => part.trim())
    .filter(Boolean);
}
