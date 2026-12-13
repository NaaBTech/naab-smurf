#!/usr/bin/env node
/**
 * Fetch the public source material used by the Draft Lab.
 *
 * Sources:
 *  - OpenDota constants (hero roster, aliases, abilities)
 *  - OpenDota heroStats (public + pro pick/win baselines)
 *  - OpenDota per-hero matchups (recent parsed public matches)
 *  - Valve's Steam CDN hero portraits/icons (used for hero identification)
 *
 * The downloaded raw material is cached in data/cache so the pipeline is
 * resumable and the generated dataset can be rebuilt without network access.
 */
import { mkdir, readFile, writeFile, access, open, rename, readdir, unlink } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Repo root from this file's location (not process.cwd()), so the script
// works when invoked by absolute path from any directory.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, 'data', 'cache');
const HERO_DIR = path.join(ROOT, 'public', 'heroes');
const ICON_DIR = path.join(HERO_DIR, 'icons');
const ABILITY_DIR = path.join(ROOT, 'public', 'abilities');
const API = 'https://api.opendota.com/api';
const CDN = 'https://cdn.cloudflare.steamstatic.com';
const CDN_FALLBACK = 'https://cdn.akamai.steamstatic.com';
const PATCH = process.env.DOTA_PATCH || '7.42';
const CONCURRENCY = Number(process.env.FETCH_CONCURRENCY || 6);
if (!Number.isInteger(CONCURRENCY) || CONCURRENCY < 1 || CONCURRENCY > 32) {
  throw new Error(`FETCH_CONCURRENCY must be an integer in 1..32, got: ${process.env.FETCH_CONCURRENCY}`);
}
const REFRESH = process.env.REFRESH_CACHE === '1' || process.argv.includes('--refresh');

await mkdir(CACHE, { recursive: true });
await mkdir(ICON_DIR, { recursive: true });
await mkdir(ABILITY_DIR, { recursive: true });

const exists = async (file) => {
  try {
    await access(file, fsConstants.F_OK);
    return true;
  } catch {
    return false;
  }
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const MAX_IMAGE_BYTES = 2_000_000;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function isPngBuffer(buffer) {
  return buffer.length >= PNG_SIGNATURE.length && buffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE);
}

async function isValidPngFile(file) {
  let handle;
  try {
    handle = await open(file, 'r');
    const buffer = Buffer.alloc(PNG_SIGNATURE.length);
    const { bytesRead } = await handle.read(buffer, 0, PNG_SIGNATURE.length, 0);
    return bytesRead === PNG_SIGNATURE.length && buffer.equals(PNG_SIGNATURE);
  } catch {
    return false;
  } finally {
    await handle?.close().catch(() => {});
  }
}

/** Write via a temp sibling + rename so an interrupted run never leaves a truncated cache file behind. */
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
 * Basename of a remote image path, or null when it is not a plain safe
 * filename. Both `/` and `\` are treated as separators: on Windows a
 * backslash segment would otherwise survive `split('/').pop()` and traverse
 * out of the target directory via path.join.
 */
function safeImageFilename(rawPath) {
  if (typeof rawPath !== 'string') return null;
  const name = rawPath.split('?')[0].split(/[\\/]/).pop() ?? '';
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name) || name.includes('..')) return null;
  if (!name.toLowerCase().endsWith('.png')) return null;
  return name;
}

/** Final-URL host allowlist: redirects may only land on the known sources. */
const ALLOWED_HOSTS = new Set(['api.opendota.com', 'cdn.cloudflare.steamstatic.com', 'cdn.akamai.steamstatic.com']);
function assertAllowedHost(urlString) {
  const host = new URL(urlString).hostname;
  if (!ALLOWED_HOSTS.has(host)) {
    throw new Error(`Refusing response from unapproved host after redirects: ${host}`);
  }
}

/** Read a response body with a hard byte cap (declared length can lie or be absent). */
async function readBodyCapped(response, maxBytes, label) {
  if (!response.body) {
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > maxBytes) throw new Error(`${label} exceeds ${maxBytes} bytes`);
    return buffer;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new Error(`${label} exceeds ${maxBytes} bytes`);
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks);
}

const MAX_JSON_BYTES = 25_000_000;

async function getJson(url, { retries = 4 } = {}) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: { 'User-Agent': 'NaaB-Smurf-Draft-Lab/1.0 (static dataset builder)' },
        signal: AbortSignal.timeout(30_000),
      });
      if (response.status === 429) {
        const retryHeader = response.headers.get('retry-after');
        const retryAfter = retryHeader ? Number(retryHeader) : NaN;
        const cooldownMs =
          Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter * 1000, 120_000) : 62_000;
        const err = new Error(`HTTP 429 for ${url}`);
        err.status = 429;
        err.waitMs = cooldownMs;
        throw err;
      }
      if (response.status >= 500) {
        const err = new Error(`HTTP ${response.status} for ${url}`);
        err.status = response.status;
        throw err;
      }
      if (!response.ok) {
        const err = new Error(`HTTP ${response.status} for ${url}`);
        err.status = response.status;
        throw err;
      }
      try {
        assertAllowedHost(response.url);
      } catch (err) {
        await response.body?.cancel().catch(() => {});
        throw err;
      }
      const jsonContentType = response.headers.get('content-type') ?? '';
      if (jsonContentType && !jsonContentType.toLowerCase().includes('json')) {
        await response.body?.cancel().catch(() => {});
        throw new Error(`Unexpected content-type "${jsonContentType}" for JSON endpoint ${url}`);
      }
      const remHeader = response.headers.get('x-rate-limit-remaining-minute');
      const remainingMin = remHeader !== null ? Number(remHeader) : NaN;
      if (Number.isFinite(remainingMin) && remainingMin <= 2) {
        console.log('  OpenDota minute quota nearly exhausted; pausing 62s...');
        await sleep(62_000);
      }
      const body = await readBodyCapped(response, MAX_JSON_BYTES, `JSON from ${url}`);
      return JSON.parse(body.toString('utf8'));
    } catch (error) {
      lastError = error;
      // Only transient failures retry: 429/5xx responses, timeouts and network
      // errors (no HTTP status). Deterministic 4xx fails immediately, and no
      // sleep happens after the final attempt.
      const retryable = error.status === undefined || error.status === 429 || error.status >= 500;
      if (!retryable || attempt === retries) throw error;
      const wait = error.waitMs ?? Math.min(1500 * (attempt + 1) ** 2, 30_000);
      console.warn(`  retry ${attempt + 1}/${retries} in ${wait}ms: ${error.message}`);
      await sleep(wait);
    }
  }
  throw lastError;
}

async function download(url, destination, fallbackUrl = null) {
  // A cached file is only trusted when it is actually a PNG; a truncated or
  // HTML-body download from an earlier run is re-fetched (REFRESH also forces).
  if (!REFRESH && (await exists(destination)) && (await isValidPngFile(destination))) return false;
  const targets = fallbackUrl ? [url, fallbackUrl] : [url];
  let lastError;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const target = targets[attempt % targets.length];
    try {
      const response = await fetch(target, { signal: AbortSignal.timeout(15_000) });
      if (!response.ok) throw new Error(`HTTP ${response.status} downloading ${target}`);
      try {
        assertAllowedHost(response.url);
      } catch (err) {
        await response.body?.cancel().catch(() => {});
        throw err;
      }
      const contentType = response.headers.get('content-type') ?? '';
      if (contentType && !contentType.toLowerCase().includes('image/png')) {
        await response.body?.cancel().catch(() => {});
        throw new Error(`Unexpected content-type "${contentType}" downloading ${target}`);
      }
      const declared = Number(response.headers.get('content-length'));
      if (Number.isFinite(declared) && declared > MAX_IMAGE_BYTES) {
        await response.body?.cancel().catch(() => {});
        throw new Error(`Image exceeds ${MAX_IMAGE_BYTES} bytes downloading ${target}`);
      }
      const buffer = await readBodyCapped(response, MAX_IMAGE_BYTES, `Image ${target}`);
      if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
        throw new Error(`Image size ${buffer.length} out of range downloading ${target}`);
      }
      if (!isPngBuffer(buffer)) throw new Error(`Response is not a PNG downloading ${target}`);
      await writeFileAtomic(destination, buffer);
      return true;
    } catch (error) {
      lastError = error;
      if (attempt < 2) await sleep(500 * (attempt + 1));
    }
  }
  throw lastError;
}

async function mapLimit(items, limit, worker) {
  const results = Array.from({ length: items.length });
  let cursor = 0;
  async function run() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}

async function cachedJson(name, url) {
  const file = path.join(CACHE, name);
  if (!REFRESH && (await exists(file))) {
    try {
      console.log(`  cache ${name}`);
      return JSON.parse(await readFile(file, 'utf8'));
    } catch {
      console.warn(`  cache ${name} is corrupt; refetching`);
    }
  }
  const data = await getJson(url);
  await writeFileAtomic(file, JSON.stringify(data));
  return data;
}

console.log('NaaB Smurf data pipeline');
console.log('1/5 roster + ability constants');
const heroConstants = await cachedJson('heroes.json', `${API}/constants/heroes`);
const heroAbilities = await cachedJson('hero_abilities.json', `${API}/constants/hero_abilities`);
const abilityConstants = await cachedJson('abilities.json', `${API}/constants/abilities`);
const heroes = Object.values(heroConstants)
  .filter((hero) => hero && typeof hero === 'object')
  .sort((a, b) => String(a.localized_name ?? '').localeCompare(String(b.localized_name ?? '')));
console.log(`  ${heroes.length} heroes`);

console.log('2/5 public meta');
const heroStats = await cachedJson('hero_stats.json', `${API}/heroStats`);

console.log('3/5 pairwise matchups (rate limited, resumable)');
let fetched = 0;
const matchups = {};
const seenHeroIds = new Set();
for (const hero of heroes) {
  if (!Number.isInteger(hero.id) || hero.id <= 0) {
    throw new Error(`Invalid hero id in OpenDota constants: ${hero.id}`);
  }
  if (seenHeroIds.has(hero.id)) {
    throw new Error(`Duplicate hero id in OpenDota constants: ${hero.id}`);
  }
  seenHeroIds.add(hero.id);
  const cacheFile = path.join(CACHE, `matchups_${hero.id}.json`);
  let rows;
  let cacheOk = false;
  if (!REFRESH && (await exists(cacheFile))) {
    try {
      rows = JSON.parse(await readFile(cacheFile, 'utf8'));
      cacheOk = Array.isArray(rows);
    } catch {
      cacheOk = false;
    }
    if (!cacheOk) console.warn(`  cache matchups_${hero.id}.json is corrupt; refetching`);
  }
  if (!cacheOk) {
    rows = await getJson(`${API}/heroes/${hero.id}/matchups`);
    if (!Array.isArray(rows)) throw new Error(`Matchup payload for hero ${hero.id} is not a list`);
    await writeFileAtomic(cacheFile, JSON.stringify(rows));
    fetched += 1;
    process.stdout.write(`  fetched ${hero.localized_name} (${fetched}/${heroes.length} downloaded)\n`);
    // OpenDota's free tier allows ~60 requests/minute.
    await sleep(1100);
  }
  const seenOpps = new Set();
  const mappedRows = [];
  for (const row of rows) {
    if (
      !row ||
      typeof row !== 'object' ||
      !Number.isInteger(row.hero_id) ||
      row.hero_id <= 0 ||
      !Number.isInteger(row.games_played) ||
      !Number.isInteger(row.wins)
    ) {
      throw new Error(`Malformed matchup row for hero ${hero.id}: ${JSON.stringify(row)}`);
    }
    if (row.games_played <= 0 || row.hero_id === hero.id) continue;
    if (row.wins < 0 || row.wins > row.games_played) {
      throw new Error(`Matchup wins out of range for hero ${hero.id} vs ${row.hero_id}: ${row.wins}/${row.games_played}`);
    }
    if (seenOpps.has(row.hero_id)) {
      throw new Error(`Duplicate matchup opponent ${row.hero_id} for hero ${hero.id}`);
    }
    seenOpps.add(row.hero_id);
    mappedRows.push({ opp: row.hero_id, games: row.games_played, wins: row.wins });
  }
  matchups[hero.id] = mappedRows.sort((a, b) => b.games - a.games);
}
console.log(`  ${Object.keys(matchups).length} matchup tables ready`);

const normalizeAbilityName = (value) =>
  String(value)
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

async function collectReferencedAbilities() {
  const referenced = new Set(['sun strike', 'ravens veil']);
  const [mechSrc, profSrc] = await Promise.all([
    readFile(path.join(ROOT, 'src', 'data', 'mechanics.ts'), 'utf8'),
    readFile(path.join(ROOT, 'src', 'data', 'heroProfiles.ts'), 'utf8'),
  ]);
  for (const raw of mechSrc.matchAll(/ability:\s*'((?:\\'|[^'])*)'|ability:\s*"([^"]*)"/g)) {
    const val = (raw[1] ?? raw[2]).replace(/\\'/g, "'");
    for (const part of val.split(/\s*\+\s*/)) referenced.add(normalizeAbilityName(part));
  }
  for (const arr of mechSrc.matchAll(/abilities:\s*\[([^\]]+)\]/g)) {
    for (const item of arr[1].matchAll(/'((?:\\'|[^'])*)'|"([^"]*)"/g)) {
      referenced.add(normalizeAbilityName((item[1] ?? item[2]).replace(/\\'/g, "'")));
    }
  }
  for (const raw of profSrc.matchAll(/t\([^,]+,\s*[123],\s*(?:'((?:\\'|[^'])*)'|"([^"]*)")\)/g)) {
    referenced.add(normalizeAbilityName((raw[1] ?? raw[2]).replace(/\\'/g, "'")));
  }
  return referenced;
}

console.log('4/5 hero portraits, icons + ability icons');
const imageJobs = [];
for (const hero of heroes) {
  const portrait = safeImageFilename(hero.img);
  const icon = safeImageFilename(hero.icon);
  if (!portrait || !icon) {
    throw new Error(`Refusing unsafe hero image path for ${hero.localized_name}: img=${hero.img} icon=${hero.icon}`);
  }
  imageJobs.push({
    url: `${CDN}${hero.img.split('?')[0]}`,
    fallback: `${CDN_FALLBACK}${hero.img.split('?')[0]}`,
    dest: path.join(HERO_DIR, portrait),
    label: `portrait ${portrait}`,
  });
  imageJobs.push({
    url: `${CDN}${hero.icon.split('?')[0]}`,
    fallback: `${CDN_FALLBACK}${hero.icon.split('?')[0]}`,
    dest: path.join(ICON_DIR, icon),
    label: `icon ${icon}`,
  });
}

const referencedAbilities = await collectReferencedAbilities();
const heroSkillKeys = new Set(['invoker_sun_strike', 'kez_ravens_veil']);
for (const kit of Object.values(heroAbilities)) {
  for (const key of kit.abilities || []) heroSkillKeys.add(key);
}
const abilityImages = {};
const seenAbilityNames = new Set();
const orderedAbilityEntries = [
  ...Object.entries(abilityConstants).filter(([key]) => heroSkillKeys.has(key)),
  ...Object.entries(abilityConstants).filter(([key]) => !heroSkillKeys.has(key)),
];
for (const [key, ability] of orderedAbilityEntries) {
  if (!ability?.dname || !ability?.img) continue;
  if (/generic|hidden|special_bonus|empty/i.test(key) || /generic|hidden|special bonus|empty/i.test(ability.dname)) {
    continue;
  }
  const normalized = normalizeAbilityName(ability.dname);
  if (!normalized || !referencedAbilities.has(normalized) || seenAbilityNames.has(normalized)) continue;
  seenAbilityNames.add(normalized);
  const cleanImg = ability.img.split('?')[0];
  const filename = safeImageFilename(cleanImg);
  if (!filename) continue;
  abilityImages[key] = cleanImg;
  imageJobs.push({
    url: `${CDN}${cleanImg}`,
    fallback: `${CDN_FALLBACK}${cleanImg}`,
    dest: path.join(ABILITY_DIR, filename),
    label: `ability ${filename}`,
  });
}

let downloaded = 0;
const failedImages = [];
await mapLimit(imageJobs, CONCURRENCY, async (job) => {
  try {
    if (await download(job.url, job.dest, job.fallback)) downloaded += 1;
  } catch (error) {
    failedImages.push(`${job.label}: ${error.message}`);
    console.warn(`  image failed: ${job.label}: ${error.message}`);
  }
});
// A "successful" run must mean a complete asset set: shipping raw.json with
// missing portraits would only surface as broken images in production.
if (failedImages.length > 0) {
  throw new Error(
    `${failedImages.length} of ${imageJobs.length} images failed to download; refusing to write an incomplete dataset:\n  ${failedImages.slice(0, 10).join('\n  ')}`,
  );
}
console.log(
  `  ${downloaded} images downloaded, ${imageJobs.length - downloaded} already cached, 0 failed`,
);

// Prune orphan PNGs from renamed/removed upstream heroes so they are not
// copied into every dist/ (and committed by the daily workflow) forever.
async function pruneUnreferencedPngs(dir, referencedNames) {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.png')) continue;
    if (!referencedNames.has(entry.name)) {
      await unlink(path.join(dir, entry.name));
      console.log(`  pruned stale image ${path.relative(ROOT, path.join(dir, entry.name))}`);
    }
  }
}
const referencedByDir = new Map([
  [HERO_DIR, new Set()],
  [ICON_DIR, new Set()],
  [ABILITY_DIR, new Set()],
]);
for (const job of imageJobs) referencedByDir.get(path.dirname(job.dest))?.add(path.basename(job.dest));
for (const [dir, names] of referencedByDir) await pruneUnreferencedPngs(dir, names);

console.log('5/5 writing raw manifest');
const raw = {
  source: {
    provider: 'OpenDota',
    urls: {
      heroes: `${API}/constants/heroes`,
      heroStats: `${API}/heroStats`,
      matchups: `${API}/heroes/{hero_id}/matchups`,
      abilities: `${API}/constants/abilities`,
    },
    retrievedAt: new Date().toISOString(),
    patch: PATCH,
    attribution: 'OpenDota (open source Dota 2 data platform). Hero imagery © Valve Corporation.',
  },
  heroes,
  heroStats,
  matchups,
  abilityNames: Object.fromEntries(
    Object.entries(abilityConstants)
      .filter(([, ability]) => ability?.dname)
      .map(([key, ability]) => [key, ability.dname]),
  ),
  abilityImages,
  heroAbilities,
};
await writeFileAtomic(path.join(CACHE, 'raw.json'), JSON.stringify(raw));
console.log('Done. Run `npm run data:build` to generate the typed dataset.');
