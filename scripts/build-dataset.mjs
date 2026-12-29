#!/usr/bin/env node
/**
 * Transform the cached OpenDota material into the compact, versioned dataset
 * consumed by the static application.
 */
import { readFile, writeFile, mkdir, rename, unlink, lstat, copyFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, 'data', 'cache');
const OUT = path.join(ROOT, 'src', 'data', 'generated');
// Strict CLI: this stage takes no arguments; a stray flag must fail loudly
// instead of building with silently-ignored intent.
if (process.argv.length > 2) {
  throw new Error(`Unknown argument(s): ${process.argv.slice(2).join(' ')}. Usage: node scripts/build-dataset.mjs`);
}
const PATCH = process.env.DOTA_PATCH || '7.42';
const GAME_PATCH = process.env.DOTA_GAME_PATCH || '7.42a';
// Valve shipped 7.42a on 24 November 2026 and added Bex (non-CM, hero 128)
// on 9 December 2026 with no numbered balance patch. Keep release & review dates separate.
const GAME_PATCH_VERIFIED = process.env.DOTA_PATCH_VERIFIED_AT || '2026-12-10';
for (const [name, value] of [['DOTA_PATCH', PATCH], ['DOTA_GAME_PATCH', GAME_PATCH]]) {
  if (!/^\d+\.\d+[a-z]?$/.test(value)) throw new Error(`${name} must look like 7.42 or 7.42a, got: ${value}`);
}
/** Real calendar date check: 2026-02-31 matches the shape but is not a date. */
function assertCalendarDate(name, value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const date = match ? new Date(Date.UTC(+match[1], +match[2] - 1, +match[3])) : null;
  if (
    !date ||
    date.getUTCFullYear() !== +match[1] ||
    date.getUTCMonth() !== +match[2] - 1 ||
    date.getUTCDate() !== +match[3]
  ) {
    throw new Error(`${name} must be a real YYYY-MM-DD calendar date, got: ${value}`);
  }
  return value;
}
assertCalendarDate('DOTA_PATCH_VERIFIED_AT', GAME_PATCH_VERIFIED);
// Release dates belong to a specific patch label. Overriding the label
// without its release date would publish false provenance, so require both.
function releaseDate(envName, patch, defaultPatch, defaultDate) {
  const value = process.env[envName];
  if (value) {
    return assertCalendarDate(envName, value);
  }
  if (patch !== defaultPatch) {
    throw new Error(`${envName} must be set when the patch label is overridden (${patch} != ${defaultPatch})`);
  }
  return defaultDate;
}
const PATCH_RELEASED = releaseDate('DOTA_PATCH_RELEASED', PATCH, '7.42', '2026-11-18');
const GAME_PATCH_RELEASED = releaseDate('DOTA_GAME_PATCH_RELEASED', GAME_PATCH, '7.42a', '2026-11-24');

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

/** Write every output to a temp sibling first, then rename them all: a
 * validation or write failure leaves the previous generated set untouched
 * instead of a half-updated mix. */
async function writeAllAtomic(entries) {
  const temps = [];
  const backups = [];
  try {
    for (const [file, data] of entries) {
      const tmp = `${file}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      temps.push([tmp, file]);
      await writeFile(tmp, data);
    }
    // Back up every existing target before the rename phase so a failure
    // mid-rename restores the previous generated set instead of leaving a
    // half-updated mix beside fresh files.
    for (const [, file] of temps) {
      const backup = `${file}.bak-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      try {
        await copyFile(file, backup);
        backups.push([backup, file]);
      } catch {
        backups.push([null, file]);
      }
    }
    for (const [tmp, file] of temps) await rename(tmp, file);
  } catch (error) {
    for (const [tmp] of temps) await unlink(tmp).catch(() => {});
    for (const [backup, file] of backups) {
      if (backup) await rename(backup, file).catch(() => {});
    }
    throw error;
  }
  for (const [backup] of backups) {
    if (backup) await unlink(backup).catch(() => {});
  }
}

await mkdir(OUT, { recursive: true });
if ((await lstat(OUT).catch(() => null))?.isSymbolicLink()) {
  throw new Error(`Refusing to write through symlinked directory: ${path.relative(ROOT, OUT)}`);
}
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
if (!raw.source || typeof raw.source !== 'object') {
  throw new Error('Cache raw.json has no source block; run data:fetch first');
}
if (raw.source.patch !== PATCH) {
  throw new Error(
    `Cache was fetched for patch ${raw.source.patch} but build labels it ${PATCH}; re-fetch with DOTA_PATCH=${PATCH} (data:update refreshes) instead of relabelling old statistics`,
  );
}
const retrievedMs = Date.parse(raw.source.retrievedAt);
if (
  typeof raw.source.retrievedAt !== 'string' ||
  !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(raw.source.retrievedAt) ||
  Number.isNaN(retrievedMs) ||
  new Date(retrievedMs).toISOString().slice(0, 10) !== raw.source.retrievedAt.slice(0, 10)
) {
  throw new Error(`Cache raw.json source.retrievedAt is not a strict ISO-8601 UTC timestamp: ${raw.source.retrievedAt}`);
}
{
  const today = new Date().toISOString().slice(0, 10);
  if (GAME_PATCH_VERIFIED > today) {
    throw new Error(`DOTA_PATCH_VERIFIED_AT (${GAME_PATCH_VERIFIED}) is in the future (today ${today}); refusing false review provenance`);
  }
  const versionOf = (label) => {
    const match = /^(\d+)\.(\d+)([a-z]?)$/.exec(label);
    return [Number(match[1]), Number(match[2]), match[3] ? match[3].charCodeAt(0) - 96 : 0];
  };
  const [gMajor, gMinor, gLetter] = versionOf(GAME_PATCH);
  const [pMajor, pMinor, pLetter] = versionOf(PATCH);
  if (
    gMajor < pMajor ||
    (gMajor === pMajor && (gMinor < pMinor || (gMinor === pMinor && gLetter < pLetter)))
  ) {
    throw new Error(`Game patch ${GAME_PATCH} predates statistics patch ${PATCH}; check DOTA_PATCH / DOTA_GAME_PATCH`);
  }
  // Source URLs are republished in dataset.json; only known OpenDota API
  // URLs may pass through (no javascript:/foreign-host passthrough).
  if (raw.source.urls !== undefined) {
    if (!raw.source.urls || typeof raw.source.urls !== 'object' || Array.isArray(raw.source.urls)) {
      throw new Error('Cache raw.json source.urls is not an object');
    }
    for (const [name, value] of Object.entries(raw.source.urls)) {
      let url;
      try {
        url = new URL(String(value));
      } catch {
        throw new Error(`Cache raw.json source.urls.${name} is not a URL: ${value}`);
      }
      if (url.protocol !== 'https:' || url.hostname !== 'api.opendota.com' || (url.port !== '' && url.port !== '443')) {
        throw new Error(`Cache raw.json source.urls.${name} is not an OpenDota API URL: ${value}`);
      }
    }
  }
}
if (retrievedMs > Date.now() + 5 * 60_000) {
  throw new Error(`Cache raw.json source.retrievedAt is in the future: ${raw.source.retrievedAt}; refusing to stamp false freshness`);
}
// Date ordering: review cannot predate the game patch it reviewed, and
// neither release can postdate the retrieval it supposedly fed.
if (GAME_PATCH_VERIFIED < GAME_PATCH_RELEASED) {
  throw new Error(`DOTA_PATCH_VERIFIED_AT (${GAME_PATCH_VERIFIED}) predates game patch release (${GAME_PATCH_RELEASED})`);
}
{
  const retrievedDateOnly = new Date(retrievedMs).toISOString().slice(0, 10);
  if (PATCH_RELEASED > retrievedDateOnly || GAME_PATCH_RELEASED > retrievedDateOnly) {
    throw new Error(
      `Patch release date(s) (${PATCH_RELEASED} / ${GAME_PATCH_RELEASED}) postdate source retrieval (${retrievedDateOnly}); check the DOTA_*_RELEASED env values`,
    );
  }
}
// Completeness floors: a degraded upstream payload (empty/truncated tables)
// must fail here, not build into a plausible-looking dataset that the test
// suite then validates against its own claims. Floors sit well below the
// current snapshot (128 heroes, ~16k directions, ~870k games, ~6.2k pairs
// >=50 games; a sparse new hero like Bex barely moves those totals) so
// normal rolling-sample drift never trips them.
if (raw.heroes.length < 100 || raw.heroes.length > 200) {
  throw new Error(`Implausible hero count ${raw.heroes.length} in cache (expected 100..200); refusing to build from a degraded roster`);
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
    if (typeof hero.name !== 'string' || typeof hero.localized_name !== 'string' || hero.localized_name.trim() === '') {
      throw new Error(`Hero ${hero.id} is missing/empty name/localized_name in cache`);
    }
    if (typeof hero.cm_enabled !== 'boolean') {
      throw new Error(`Hero ${hero.id} cm_enabled is not a boolean in cache: ${JSON.stringify(hero.cm_enabled)}`);
    }
    const slug = slugOf(hero);
    const portrait = safeImageFilename(hero.img);
    const icon = safeImageFilename(hero.icon);
    if (!portrait || !icon) {
      throw new Error(`Refusing unsafe hero image path for ${hero.localized_name}: img=${hero.img} icon=${hero.icon}`);
    }
    if (!/^[a-z0-9_]+$/.test(slug)) throw new Error(`Hero ${hero.id} has an unsafe slug: ${slug}`);
    if (!['str', 'agi', 'int', 'all'].includes(hero.primary_attr)) {
      throw new Error(`Hero ${hero.id} has unknown primary_attr: ${hero.primary_attr}`);
    }
    if (!['Melee', 'Ranged'].includes(hero.attack_type)) {
      throw new Error(`Hero ${hero.id} has unknown attack_type: ${hero.attack_type}`);
    }
    if (hero.roles !== undefined && (!Array.isArray(hero.roles) || hero.roles.some((r) => typeof r !== 'string'))) {
      throw new Error(`Hero ${hero.id} roles is not a string array`);
    }
    if (hero.aliases !== undefined && (!Array.isArray(hero.aliases) || hero.aliases.some((a) => typeof a !== 'string'))) {
      throw new Error(`Hero ${hero.id} aliases is not a string array`);
    }
    return {
      id: hero.id,
      slug,
      name: hero.localized_name,
      attr: hero.primary_attr,
      attack: hero.attack_type,
      roles: hero.roles || [],
      cmEnabled: hero.cm_enabled,
      portrait: `heroes/${portrait}`,
      icon: `heroes/icons/${icon}`,
      aliases: (() => {
        const seenLower = new Set();
        return [...(hero.aliases || []), slug.replace(/_/g, ' ')].filter((alias) => {
          const lower = alias.toLowerCase();
          if (seenLower.has(lower)) return false;
          seenLower.add(lower);
          return true;
        });
      })(),
      abilities: displayAbilities(hero.name),
    };
  })
  .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)); // codepoint order, locale-independent

const byId = new Map(heroes.map((hero) => [hero.id, hero]));
if (byId.size !== heroes.length) {
  throw new Error(`Duplicate hero ids in cache (${heroes.length} rows, ${byId.size} unique)`);
}
for (const field of ['slug', 'portrait', 'icon', 'name']) {
  const values = new Set(heroes.map((hero) => hero[field].toLowerCase()));
  if (values.size !== heroes.length) throw new Error(`Duplicate hero ${field} values in cache`);
}
const heroStats = new Map(raw.heroStats.map((row) => [row.id, row]));
if (heroStats.size !== raw.heroStats.length) {
  throw new Error('Duplicate hero ids in heroStats cache');
}
const meta = heroes.map((hero) => {
  const row = heroStats.get(hero.id);
  if (!row) {
    throw new Error(`heroStats has no row for hero ${hero.id} (${hero.name}); refusing to zero-fill meta`);
  }
  for (const key of ['pub_pick', 'pub_win', 'pro_pick', 'pro_win', 'pro_ban']) {
    const value = row[key];
    // Required, not optional: a missing pub_win zero-filled downstream would
    // publish a fabricated 0% win rate for that hero.
    if (!Number.isInteger(value) || value < 0 || value > 10_000_000) {
      throw new Error(`Invalid/missing/implausible ${key} for hero ${hero.id} in cache: ${value}`);
    }
  }
  if (!Number.isInteger(row.pub_pick) || row.pub_pick <= 0) {
    throw new Error(`heroStats pub_pick missing/zero for hero ${hero.id} (${hero.name}); degraded upstream payload`);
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
    proBans: row.pro_ban,
  };
});
// Aggregate sanity band: across all heroes pub wins/picks must sit near
// 50% (every public game produces ~5 winning and ~5 losing hero picks).
// Outside 0.35..0.65 the upstream payload is degraded or mislabelled.
{
  const totalPicks = meta.reduce((sum, row) => sum + row.pubPicks, 0);
  const totalWins = meta.reduce((sum, row) => sum + row.pubWins, 0);
  const aggregateRate = totalPicks > 0 ? totalWins / totalPicks : 0;
  if (aggregateRate < 0.35 || aggregateRate > 0.65) {
    throw new Error(
      `Aggregate public win rate ${aggregateRate.toFixed(3)} (${totalWins}/${totalPicks}) outside sanity band 0.35..0.65; refusing to build from a degraded heroStats payload`,
    );
  }
}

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
    if (row?.opp === hero.id) {
      throw new Error(`Self-matchup row for hero ${hero.id} in cache`);
    }
    if (!Number.isInteger(row?.opp) || !byId.has(row.opp)) {
      throw new Error(`Matchup for hero ${hero.id} references unknown opponent: ${row?.opp}`);
    }
    if (!Number.isInteger(row.games) || row.games <= 0 || row.games > 10_000_000 || !Number.isInteger(row.wins) || row.wins < 0 || row.wins > row.games) {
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
if (pairs < 12_000 || totalGames < 400_000 || largePairs < 3_000) {
  throw new Error(
    `Matchup sample implausibly small (${pairs} directions, ${totalGames} games, ${largePairs} pairs >=50 games; floors 12000/400000/3000); refusing to build from a degraded payload`,
  );
}
const emptyTables = heroes.filter((hero) => matchups[hero.id].length === 0);
if (emptyTables.length > 0) {
  throw new Error(`Matchup tables empty for: ${emptyTables.map((h) => h.name).join(', ')}`);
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

// Build and validate the ability index BEFORE writing anything: a bad
// ability payload must not leave four fresh files beside a stale fifth.
if (!raw.abilityImages || typeof raw.abilityImages !== 'object' || Object.keys(raw.abilityImages).length === 0) {
  throw new Error('Cache raw.json has no abilityImages; refusing to leave a stale abilities.json in place');
}
const abilityIndex = {};
{
  const norm = (value) =>
    String(value)
      .toLowerCase()
      .replace(/[\u2019']/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  const seenFilenames = new Map();
  const skippedAbilities = [];
  // Owner slug per ability key, for shared display names (Blink, Hex): the
  // first hero keeps the plain key, later owners get `name@slug` entries the
  // UI resolves when it knows which hero's ability is being shown.
  const ownerSlugByKey = new Map();
  for (const [heroKey, kit] of Object.entries(raw.heroAbilities ?? {})) {
    const slug = heroKey.replace('npc_dota_hero_', '');
    for (const abilityKey of kit?.abilities || []) {
      if (!ownerSlugByKey.has(abilityKey)) ownerSlugByKey.set(abilityKey, slug);
    }
  }
  for (const [key, imgPath] of Object.entries(raw.abilityImages)) {
    const dname = abilityNames[key];
    if (dname !== undefined && typeof dname !== 'string') {
      throw new Error(`Ability ${key} display name is not a string in cache: ${JSON.stringify(dname)}`);
    }
    if (!dname || !imgPath) {
      skippedAbilities.push(`${key}: missing display name or image path`);
      continue;
    }
    const filename = safeImageFilename(String(imgPath));
    if (!filename) {
      skippedAbilities.push(`${key} (${dname}): unsafe image filename ${imgPath}`);
      continue;
    }
    const normalized = norm(dname);
    let indexKey = normalized;
    if (Object.hasOwn(abilityIndex, normalized)) {
      const ownerSlug = ownerSlugByKey.get(key);
      if (!ownerSlug) {
        throw new Error(`Duplicate normalized ability name "${normalized}" (${key}) with no owning hero kit; refusing to silently overwrite its icon`);
      }
      indexKey = `${normalized}@${ownerSlug}`;
      if (Object.hasOwn(abilityIndex, indexKey)) {
        throw new Error(`Duplicate owner-qualified ability entry "${indexKey}" (${key})`);
      }
    }
    const filenameKey = filename.toLowerCase();
    if (seenFilenames.has(filenameKey)) {
      throw new Error(
        `Duplicate ability icon filename "${filename}" for ${seenFilenames.get(filenameKey)} and ${key}; one icon would shadow the other`,
      );
    }
    seenFilenames.set(filenameKey, key);
    abilityIndex[indexKey] = { name: dname, icon: `abilities/${filename}` };
  }
  if (skippedAbilities.length > 0) {
    console.warn(`  ${skippedAbilities.length} ability image(s) skipped:\n    ${skippedAbilities.join('\n    ')}`);
  }
  if (Object.keys(abilityIndex).length < 100) {
    throw new Error(`Ability image index implausibly small (${Object.keys(abilityIndex).length}); refusing to overwrite abilities.json`);
  }
  if (skippedAbilities.length > 10) {
    throw new Error(`${skippedAbilities.length} ability images skipped; refusing to build a degraded ability index`);
  }
}

await writeAllAtomic([
  [path.join(OUT, 'heroes.json'), JSON.stringify(heroes)],
  [path.join(OUT, 'matchups.json'), JSON.stringify(matchups)],
  [path.join(OUT, 'meta.json'), JSON.stringify(meta)],
  [path.join(OUT, 'dataset.json'), JSON.stringify(dataset, null, 2)],
  [path.join(OUT, 'abilities.json'), JSON.stringify(abilityIndex)],
]);

console.log(`Generated ${heroes.length} heroes, ${pairs} directional matchup rows, ${totalGames.toLocaleString()} matchup games.`);
console.log(`CM pool: ${dataset.cmHeroCount}. Dataset ${dataset.id} statistics for ${PATCH}; game rules and mechanics for ${GAME_PATCH}.`);
console.log(`Output: ${path.relative(ROOT, OUT)}`);
