#!/usr/bin/env node
/**
 * Transform the cached OpenDota material into the compact, versioned dataset
 * consumed by the static application.
 */
import { readFile, writeFile, mkdir, rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, 'data', 'cache');
const OUT = path.join(ROOT, 'src', 'data', 'generated');
const PATCH = process.env.DOTA_PATCH || '7.42';
const PATCH_RELEASED = '2026-11-18';
const GAME_PATCH = process.env.DOTA_GAME_PATCH || '7.42a';
// Valve shipped 7.42a on 24 November 2026 and added Bex (non-CM, hero 128)
// on 9 December 2026 with no numbered balance patch. Keep release & review dates separate.
const GAME_PATCH_RELEASED = '2026-11-24';
const GAME_PATCH_VERIFIED = process.env.DOTA_PATCH_VERIFIED_AT || '2026-12-10';

/** Write via a temp sibling + rename so an interrupted build never leaves a truncated generated JSON behind. */
async function writeFileAtomic(file, data) {
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  try {
    await writeFile(tmp, data);
    await rename(tmp, file);
  } catch (error) {
    await unlink(tmp).catch(() => {});
    throw error;
  }
}

/**
 * Basename of a remote image path, or null when unsafe. Both separators are
 * honored so a Windows backslash segment cannot traverse out of public/.
 * (fetch-data.mjs applies the same rule when downloading.)
 */
function safeImageFilename(rawPath) {
  if (typeof rawPath !== 'string') return null;
  const name = rawPath.split('?')[0].split(/[\\/]/).pop() ?? '';
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name) || name.includes('..')) return null;
  if (!name.toLowerCase().endsWith('.png')) return null;
  return name;
}

await mkdir(OUT, { recursive: true });
const raw = JSON.parse(await readFile(path.join(CACHE, 'raw.json'), 'utf8'));
const abilityNames = raw.abilityNames || {};
if (!Array.isArray(raw.heroes) || raw.heroes.length === 0) {
  throw new Error('Cache raw.json has no heroes array; refusing to build an empty dataset');
}
if (!Array.isArray(raw.heroStats)) {
  throw new Error('Cache raw.json has no heroStats array; refusing to build meta without hero statistics');
}
if (!raw.matchups || typeof raw.matchups !== 'object') {
  throw new Error('Cache raw.json has no matchups object; refusing to build without matchup tables');
}

const slugOf = (hero) => hero.name.replace('npc_dota_hero_', '');
const displayAbilities = (heroKey) => {
  const kit = raw.heroAbilities?.[heroKey];
  if (!kit) return [];
  const seen = new Set();
  const out = [];
  for (const key of kit.abilities || []) {
    const name = abilityNames[key];
    if (!name) continue;
    if (/generic|hidden|special bonus|empty/i.test(key) || /generic|hidden|special bonus|empty/i.test(name)) continue;
    if (name.endsWith(':') || /APPLICATION DAMAGE/i.test(name)) continue;
    if (seen.has(name)) continue;
    seen.add(name);
    out.push(name);
  }
  return out;
};

const heroes = raw.heroes
  .map((hero) => {
    if (!Number.isInteger(hero?.id) || hero.id <= 0) {
      throw new Error(`Invalid hero id in cache: ${hero?.id}`);
    }
    if (typeof hero.name !== 'string' || typeof hero.localized_name !== 'string') {
      throw new Error(`Hero ${hero.id} is missing name/localized_name in cache`);
    }
    const slug = slugOf(hero);
    const portrait = safeImageFilename(hero.img);
    const icon = safeImageFilename(hero.icon);
    if (!portrait || !icon) {
      throw new Error(`Refusing unsafe hero image path for ${hero.localized_name}: img=${hero.img} icon=${hero.icon}`);
    }
    return {
      id: hero.id,
      slug,
      name: hero.localized_name,
      attr: hero.primary_attr,
      attack: hero.attack_type,
      roles: hero.roles || [],
      cmEnabled: Boolean(hero.cm_enabled),
      portrait: `heroes/${portrait}`,
      icon: `heroes/icons/${icon}`,
      aliases: Array.from(new Set([...(hero.aliases || []), slug.replace(/_/g, ' ')])),
      abilities: displayAbilities(hero.name),
    };
  })
  .sort((a, b) => a.name.localeCompare(b.name));

const byId = new Map(heroes.map((hero) => [hero.id, hero]));
if (byId.size !== heroes.length) {
  throw new Error(`Duplicate hero ids in cache (${heroes.length} rows, ${byId.size} unique)`);
}
const heroStats = new Map(raw.heroStats.map((row) => [row.id, row]));
const meta = heroes.map((hero) => {
  const row = heroStats.get(hero.id) || {};
  for (const key of ['pub_pick', 'pub_win', 'pro_pick', 'pro_win', 'pro_ban']) {
    const value = row[key];
    if (value !== undefined && (!Number.isFinite(value) || value < 0)) {
      throw new Error(`Invalid ${key} for hero ${hero.id} in cache: ${value}`);
    }
  }
  const pubPicks = row.pub_pick || 0;
  const pubWins = row.pub_win || 0;
  const proPicks = row.pro_pick || 0;
  const proWins = row.pro_win || 0;
  if (pubWins > pubPicks || proWins > proPicks) {
    throw new Error(`Win counts exceed pick counts for hero ${hero.id} in cache`);
  }
  return {
    id: hero.id,
    pubPicks,
    pubWins,
    pubRate: pubPicks >= 200 ? pubWins / pubPicks : null,
    proPicks,
    proWins,
    proRate: proPicks >= 20 ? proWins / proPicks : null,
    proBans: row.pro_ban || 0,
  };
});

// Compact directional table: each hero's win/loss record against each opponent.
// Keeping both directions preserves exactly what the provider reports rather
// than reconciling two samples into a number neither source actually measured.
const matchups = {};
let totalGames = 0;
let pairs = 0;
let largePairs = 0;
for (const hero of heroes) {
  const rows = raw.matchups[hero.id] || [];
  if (!Array.isArray(rows)) {
    throw new Error(`Matchup table for hero ${hero.id} is not a list in cache`);
  }
  const compact = [];
  const seenOpps = new Set();
  for (const row of rows) {
    if (!Number.isInteger(row?.opp) || !byId.has(row.opp)) {
      throw new Error(`Matchup for hero ${hero.id} references unknown opponent: ${row?.opp}`);
    }
    if (!Number.isInteger(row.games) || row.games <= 0 || !Number.isInteger(row.wins) || row.wins < 0 || row.wins > row.games) {
      throw new Error(`Invalid matchup counts for hero ${hero.id} vs ${row.opp}: games=${row.games} wins=${row.wins}`);
    }
    if (seenOpps.has(row.opp)) {
      throw new Error(`Duplicate matchup opponent ${row.opp} for hero ${hero.id}`);
    }
    seenOpps.add(row.opp);
    compact.push([row.opp, row.games, row.wins]);
    totalGames += row.games;
    pairs += 1;
    if (row.games >= 50) largePairs += 1;
  }
  matchups[hero.id] = compact;
}

const generatedAt = new Date().toISOString();
const retrievedDate = String(raw.source.retrievedAt).slice(0, 10);
const patchAlignment =
  retrievedDate < GAME_PATCH_RELEASED
    ? `The matchup dataset was retrieved on ${retrievedDate}, before ${GAME_PATCH} shipped on ${GAME_PATCH_RELEASED}, so it contains no ${GAME_PATCH}-era matches. OpenDota matchup and heroStats aggregates are rolling and are not patch-filtered, so the sample is not isolated to ${PATCH} either. Captains Mode rules and curated mechanics were separately reviewed against the ${GAME_PATCH} notes on ${GAME_PATCH_VERIFIED}. No ${GAME_PATCH}-only win rate is claimed.`
    : `The matchup dataset was retrieved on ${retrievedDate}, after ${GAME_PATCH} shipped on ${GAME_PATCH_RELEASED}. OpenDota matchup and heroStats aggregates are rolling and are not patch-filtered, so the sample mixes matches across ${PATCH} and ${GAME_PATCH} and is not isolated to either patch. Captains Mode rules and curated mechanics were separately reviewed against the ${GAME_PATCH} notes on ${GAME_PATCH_VERIFIED}. No ${GAME_PATCH}-only win rate is claimed.`;
const dataset = {
  id: `naab-${generatedAt.slice(0, 10).replace(/-/g, '.')}`,
  datasetVersion: `naab-${generatedAt.slice(0, 10).replace(/-/g, '.')}`,
  lastUpdated: generatedAt,
  patch: PATCH,
  patchReleased: PATCH_RELEASED,
  gamePatch: GAME_PATCH,
  gamePatchReleased: GAME_PATCH_RELEASED,
  patchVerifiedAt: GAME_PATCH_VERIFIED,
  patchNotesUrl: `https://www.dota2.com/patches/${GAME_PATCH}`,
  patchAlignment,
  generatedAt,
  sourceRetrievedAt: raw.source.retrievedAt,
  provider: 'OpenDota',
  providerUrl: 'https://www.opendota.com/',
  sourceUrls: raw.source.urls,
  rankScope: 'all-ranks',
  population: 'Parsed public matches reported by OpenDota, all ranks, all regions in the provider sample.',
  matchupWindow:
    'Recent parsed public matches. OpenDota does not publish the exact rolling window for /heroes/{id}/matchups, and the endpoint is not patch-filtered.',
  metaPopulation: `OpenDota heroStats rolling public pick/win aggregates (all ranks); not isolated to patch ${PATCH} or ${GAME_PATCH}.`,
  metaCaveat:
    `Hero pick/win aggregates are a rolling public sample, not a ${GAME_PATCH}-only cohort. The meta term is deliberately bounded.`,
  proPopulation: 'Professional picks tracked separately; never merged into public matchup rates.',
  heroCount: heroes.length,
  cmHeroCount: heroes.filter((hero) => hero.cmEnabled).length,
  matchupTables: Object.keys(matchups).length,
  matchupDirections: pairs,
  totalMatchupGames: totalGames,
  pairsWith50Games: largePairs,
  evidenceClasses: [
    {
      id: 'statistical',
      label: 'Statistical evidence',
      detail:
        'Observed directional matchup outcomes with game counts, Wilson intervals and confidence bands. Sample-size shrinkage applies.',
    },
    {
      id: 'curated',
      label: 'Curated synergy',
      detail:
        'Editorially reviewed hero combinations. Not a win rate and never labelled as one; OpenDota does not expose allied-pair outcomes.',
    },
    {
      id: 'mechanical',
      label: 'Mechanically inferred',
      detail: `Qualitative ability interactions reviewed against the ${GAME_PATCH} patch notes. Not mined probabilities, and numeric values are not modelled.`,
    },
  ],
  limitations: [
    'Pairwise samples are much smaller than the hero-level public sample; every matchup is shown with its own game count and confidence band.',
    'OpenDota does not expose allied-pair win rates, so statistical synergy is not claimed. Synergy in Draft Lab is mechanical/compositional and labelled as curated or modelled.',
    'The public dataset has no reliable rank-bracket or patch split. The UI surfaces this instead of pretending bracket-specific or patch-only evidence exists.',
    `The ${GAME_PATCH} balance changes do not retroactively filter the matchup sample; the statistics remain a rolling, multi-patch aggregate.`,
    `Mechanical interaction notes are curated editorial content reviewed against the ${GAME_PATCH} patch notes on ${GAME_PATCH_VERIFIED}, not automatically mined from ability files.`,
  ],
  attribution:
    'Match statistics: OpenDota (open source Dota 2 data platform). Hero names and imagery: Valve Corporation. NaaB Smurf is an independent fan tool, not affiliated with or endorsed by Valve.',
};

await writeFileAtomic(path.join(OUT, 'heroes.json'), JSON.stringify(heroes));
await writeFileAtomic(path.join(OUT, 'matchups.json'), JSON.stringify(matchups));
await writeFileAtomic(path.join(OUT, 'meta.json'), JSON.stringify(meta));
await writeFileAtomic(path.join(OUT, 'dataset.json'), JSON.stringify(dataset, null, 2));

if (raw.abilityImages) {
  const norm = (value) =>
    String(value)
      .toLowerCase()
      .replace(/[’']/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  const abilityIndex = {};
  for (const [key, imgPath] of Object.entries(raw.abilityImages)) {
    const dname = abilityNames[key];
    if (!dname || !imgPath) continue;
    const filename = safeImageFilename(String(imgPath));
    if (!filename) continue;
    abilityIndex[norm(dname)] = { name: dname, icon: `abilities/${filename}` };
  }
  await writeFileAtomic(path.join(OUT, 'abilities.json'), JSON.stringify(abilityIndex));
}

console.log(`Generated ${heroes.length} heroes, ${pairs} directional matchup rows, ${totalGames.toLocaleString()} matchup games.`);
console.log(`CM pool: ${dataset.cmHeroCount}. Dataset ${dataset.id} statistics for ${PATCH}; game rules and mechanics for ${GAME_PATCH}.`);
console.log(`Output: ${path.relative(ROOT, OUT)}`);
