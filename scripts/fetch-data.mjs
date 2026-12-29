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
import { mkdir, readFile, writeFile, access, open, rename, readdir, unlink, stat, lstat } from 'node:fs/promises';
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
if (!/^\d+\.\d+[a-z]?$/.test(PATCH)) {
  throw new Error(`DOTA_PATCH must look like 7.42 or 7.42a, got: ${PATCH}`);
}
// Strict CLI: an unknown flag (e.g. a typo'd --refrsh) must fail loudly
// instead of silently reusing a stale cache.
for (const arg of process.argv.slice(2)) {
  if (arg !== '--refresh') {
    throw new Error(`Unknown argument: ${arg}. Usage: node scripts/fetch-data.mjs [--refresh]`);
  }
}
const CONCURRENCY = Number(process.env.FETCH_CONCURRENCY || 6);
if (!Number.isInteger(CONCURRENCY) || CONCURRENCY < 1 || CONCURRENCY > 32) {
  throw new Error(`FETCH_CONCURRENCY must be an integer in 1..32, got: ${process.env.FETCH_CONCURRENCY}`);
}
const REFRESH = process.env.REFRESH_CACHE === '1' || process.argv.includes('--refresh');

await mkdir(CACHE, { recursive: true });
await mkdir(ICON_DIR, { recursive: true });
await mkdir(ABILITY_DIR, { recursive: true });
// A symlinked output directory would redirect downloads/prunes outside the
// repo (e.g. a planted link in a shared checkout); refuse instead of following.
for (const dir of [CACHE, HERO_DIR, ICON_DIR, ABILITY_DIR]) {
  const info = await lstat(dir).catch(() => null);
  if (info?.isSymbolicLink()) {
    throw new Error(`Refusing to write through symlinked directory: ${path.relative(ROOT, dir)}`);
  }
}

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

function pngDimensionsOk(width, height) {
  // Current assets are 32x32 icons to 256x144 portraits. Reject degenerate
  // (1x1 placeholder) and absurd dimensions from a hostile/broken CDN body.
  return width >= 16 && width <= 1024 && height >= 16 && height <= 1024;
}

function isPngBuffer(buffer) {
  // Signature + IHDR chunk + IEND trailer: a truncated download (signature
  // only) must not be trusted from cache forever.
  if (buffer.length < 45) return false;
  if (!buffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) return false;
  if (buffer.subarray(12, 16).toString('ascii') !== 'IHDR') return false;
  if (!pngDimensionsOk(buffer.readUInt32BE(16), buffer.readUInt32BE(20))) return false;
  return buffer.subarray(buffer.length - 8, buffer.length - 4).toString('ascii') === 'IEND';
}

async function isValidPngFile(file) {
  let handle;
  try {
    const { size } = await stat(file);
    if (size < 45 || size > MAX_IMAGE_BYTES) return false;
    handle = await open(file, 'r');
    const head = Buffer.alloc(24);
    const tail = Buffer.alloc(12);
    const headRead = await handle.read(head, 0, 24, 0);
    const tailRead = await handle.read(tail, 0, 12, size - 12);
    return (
      headRead.bytesRead === 24 &&
      tailRead.bytesRead === 12 &&
      head.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE) &&
      head.subarray(12, 16).toString('ascii') === 'IHDR' &&
      pngDimensionsOk(head.readUInt32BE(16), head.readUInt32BE(20)) &&
      tail.subarray(4, 8).toString('ascii') === 'IEND'
    );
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

/** Host allowlist, checked BEFORE any request is issued (and per redirect hop). */
const ALLOWED_HOSTS = new Set(['api.opendota.com', 'cdn.cloudflare.steamstatic.com', 'cdn.akamai.steamstatic.com']);
function assertAllowedHost(urlString) {
  const url = new URL(urlString);
  if (url.protocol !== 'https:' || !ALLOWED_HOSTS.has(url.hostname) || url.username || url.password || (url.port !== '' && url.port !== '443')) {
    const err = new Error(`Refusing request to unapproved URL: ${urlString}`);
    err.nonRetryable = true;
    throw err;
  }
}

/**
 * Build a CDN image URL from an untrusted upstream path. Concatenating the
 * raw path onto the origin is an SSRF hole (`@169.254.169.254/...` becomes
 * userinfo, `.evil.example/...` becomes a suffix host), so validate the
 * path shape and assert the parsed origin before fetching.
 */
function cdnImageUrl(rawPath, origin) {
  const clean = typeof rawPath === 'string' ? rawPath.split('?')[0] : '';
  if (!/^\/[A-Za-z0-9][A-Za-z0-9._~%/-]*$/.test(clean) || clean.includes('..') || clean.includes('//')) {
    throw new Error(`Refusing unsafe remote image path: ${rawPath}`);
  }
  const url = new URL(clean, origin);
  if (url.origin !== origin) throw new Error(`Remote image path escapes CDN origin: ${rawPath}`);
  return url.toString();
}

/** fetch with manual redirects: every hop is allowlist-checked before it is requested. */
async function fetchAllowed(url, options = {}) {
  let current = url;
  for (let hop = 0; hop <= 3; hop += 1) {
    assertAllowedHost(current);
    const response = await fetch(current, { ...options, redirect: 'manual' });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      await response.body?.cancel().catch(() => {});
      if (!location) return response;
      current = new URL(location, current).toString();
      continue;
    }
    return response;
  }
  const err = new Error(`Too many redirects for ${url}`);
  err.nonRetryable = true;
  throw err;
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
      const response = await fetchAllowed(url, {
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
      const jsonContentType = response.headers.get('content-type') ?? '';
      if (jsonContentType && !jsonContentType.toLowerCase().includes('json')) {
        await response.body?.cancel().catch(() => {});
        const err = new Error(`Unexpected content-type "${jsonContentType}" for JSON endpoint ${url}`);
        err.nonRetryable = true;
        throw err;
      }
      const remHeader = response.headers.get('x-rate-limit-remaining-minute');
      const remainingMin = remHeader !== null ? Number(remHeader) : NaN;
      // Read the body BEFORE any quota pause: the 30s abort signal covers
      // the body read, so sleeping first would abort a healthy response.
      const body = await readBodyCapped(response, MAX_JSON_BYTES, `JSON from ${url}`);
      if (Number.isFinite(remainingMin) && remainingMin <= 2) {
        console.log('  OpenDota minute quota nearly exhausted; pausing 62s...');
        await sleep(62_000);
      }
      try {
        return JSON.parse(body.toString('utf8'));
      } catch (parseError) {
        parseError.nonRetryable = true;
        throw parseError;
      }
    } catch (error) {
      lastError = error;
      // Only transient failures retry: 429/5xx responses, timeouts and network
      // errors (no HTTP status). Deterministic 4xx fails immediately, and no
      // sleep happens after the final attempt.
      const retryable = !error.nonRetryable && (error.status === undefined || error.status === 429 || error.status >= 500);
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
      const response = await fetchAllowed(target, { signal: AbortSignal.timeout(15_000) });
      if (!response.ok) {
        const err = new Error(`HTTP ${response.status} downloading ${target}`);
        err.status = response.status;
        throw err;
      }
      const contentType = response.headers.get('content-type') ?? '';
      if (contentType && !contentType.toLowerCase().includes('image/png')) {
        await response.body?.cancel().catch(() => {});
        const err = new Error(`Unexpected content-type "${contentType}" downloading ${target}`);
        err.nonRetryable = true;
        throw err;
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
      if (!isPngBuffer(buffer)) {
        const err = new Error(`Response is not a PNG downloading ${target}`);
        err.nonRetryable = true;
        throw err;
      }
      await writeFileAtomic(destination, buffer);
      return true;
    } catch (error) {
      lastError = error;
      // Deterministic failures (unapproved host, wrong content type, not a
      // PNG) will not heal on the SAME target, but the fallback CDN may serve
      // a good copy, so try each target once before giving up.
      if (error.nonRetryable && attempt >= targets.length - 1) break;
      if (error.status === 404 && attempt >= targets.length - 1) break;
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

// Freshness honesty: retrievedAt must describe the oldest source material
// actually used, not the moment this script ran over a warm cache. Every
// JSON cache file gets a manifest entry {fetchedAt, patch} stamped at fetch
// time; reuse trusts the manifest, not the (touchable) file mtime.
const MANIFEST_FILE = path.join(CACHE, 'manifest.json');
let cacheManifest = { files: {} };
let manifestUsable = false;
try {
  const parsed = JSON.parse(await readFile(MANIFEST_FILE, 'utf8'));
  if (
    parsed &&
    typeof parsed === 'object' &&
    !Array.isArray(parsed) &&
    parsed.files &&
    typeof parsed.files === 'object' &&
    !Array.isArray(parsed.files)
  ) {
    cacheManifest = parsed;
    manifestUsable = true;
  } else {
    console.warn('  cache manifest.json has an unexpected shape; cached files will not be reused');
  }
} catch {
  /* no manifest yet: cached files will not be reused (fail closed below) */
}
async function recordFetch(name) {
  cacheManifest.files[name] = { fetchedAt: new Date().toISOString(), patch: PATCH };
  await writeFileAtomic(MANIFEST_FILE, JSON.stringify(cacheManifest, null, 2));
}

let oldestSourceAt = null;
let reusedCache = false;
async function noteCacheUse(file, name) {
  reusedCache = true;
  const entry = manifestUsable ? cacheManifest.files[name] : undefined;
  // Fail closed: without a manifest entry there is no trustworthy fetchedAt
  // or patch label for this file. The old mtime fallback let a deleted or
  // corrupted manifest relabel old statistics and launder their freshness.
  if (!entry || typeof entry !== 'object') {
    throw new Error(
      `Cache ${name} has no manifest entry, so its patch label and fetch time cannot be verified; re-run with --refresh (npm run data:fetch -- --refresh) instead of reusing unverifiable cache`,
    );
  }
  // Relabelling guard: material fetched under another patch label must
  // never be reused under this one. Fail, do not warn-and-continue.
  if (entry.patch !== PATCH) {
    throw new Error(
      `Cache ${name} was fetched for patch ${entry.patch} but DOTA_PATCH is ${PATCH}; re-run with --refresh instead of relabelling old statistics`,
    );
  }
  const fetchedAt = new Date(entry.fetchedAt);
  if (Number.isNaN(fetchedAt.getTime())) {
    throw new Error(
      `Cache manifest entry for ${name} has an invalid fetchedAt (${entry.fetchedAt}); re-run with --refresh instead of guessing freshness from file mtime`,
    );
  }
  if (!oldestSourceAt || fetchedAt < oldestSourceAt) oldestSourceAt = fetchedAt;
}

const isNonEmptyObject = (value) =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length > 0;
const isHeroStatsShape = (value) =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.every((row) => row && typeof row === 'object' && Number.isInteger(row.id) && row.id > 0);

async function cachedJson(name, url, validate = isNonEmptyObject) {
  const file = path.join(CACHE, name);
  if (!REFRESH && (await exists(file))) {
    let parsed;
    try {
      parsed = JSON.parse(await readFile(file, 'utf8'));
    } catch {
      console.warn(`  cache ${name} is corrupt; refetching`);
    }
    if (parsed !== undefined && !validate(parsed)) {
      // Shape-invalid cache must self-heal by refetching, not poison every
      // later run (the old code trusted any parseable JSON forever).
      console.warn(`  cache ${name} has an unexpected shape; refetching`);
      parsed = undefined;
    }
    if (parsed !== undefined) {
      console.log(`  cache ${name}`);
      await noteCacheUse(file, name);
      return parsed;
    }
  }
  const data = await getJson(url);
  if (!validate(data)) {
    throw new Error(`Payload from ${url} has an unexpected shape; refusing to cache it as ${name}`);
  }
  await writeFileAtomic(file, JSON.stringify(data));
  await recordFetch(name);
  return data;
}

console.log('NaaB Smurf data pipeline');
console.log('1/5 roster + ability constants');
const heroConstants = await cachedJson('heroes.json', `${API}/constants/heroes`);
const heroAbilities = await cachedJson('hero_abilities.json', `${API}/constants/hero_abilities`);
const abilityConstants = await cachedJson('abilities.json', `${API}/constants/abilities`);
const heroes = Object.values(heroConstants)
  .filter((hero) => hero && typeof hero === 'object')
  .sort((a, b) => {
    // Deterministic codepoint order (localeCompare varies with ICU/locale).
    const an = String(a.localized_name ?? '');
    const bn = String(b.localized_name ?? '');
    return an < bn ? -1 : an > bn ? 1 : 0;
  });
console.log(`  ${heroes.length} heroes`);
// Completeness floors BEFORE any download or prune: a degraded roster must
// fail here, not prune every committed portrait/icon and exit 0 (the build
// stage floors run too late to protect the image directories).
if (heroes.length < 100 || heroes.length > 200) {
  throw new Error(`Implausible hero roster size ${heroes.length} (expected 100..200); refusing to fetch or prune images from a degraded payload`);
}

console.log('2/5 public meta');
const heroStats = await cachedJson('hero_stats.json', `${API}/heroStats`, isHeroStatsShape);
if (heroStats.length < 100) {
  throw new Error(`Only ${heroStats.length} heroStats rows; refusing to continue with a degraded payload`);
}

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
  const rowsShapeOk = (value) =>
    Array.isArray(value) &&
    value.every(
      (row) =>
        row &&
        typeof row === 'object' &&
        Number.isInteger(row.hero_id) &&
        row.hero_id > 0 &&
        Number.isInteger(row.games_played) &&
        Number.isInteger(row.wins),
    );
  let rows;
  let cacheOk = false;
  if (!REFRESH && (await exists(cacheFile))) {
    try {
      rows = JSON.parse(await readFile(cacheFile, 'utf8'));
      cacheOk = rowsShapeOk(rows);
    } catch {
      cacheOk = false;
    }
    if (!cacheOk) console.warn(`  cache matchups_${hero.id}.json is corrupt or malformed; refetching`);
    else await noteCacheUse(cacheFile, `matchups_${hero.id}.json`);
  }
  if (!cacheOk) {
    rows = await getJson(`${API}/heroes/${hero.id}/matchups`);
    if (!rowsShapeOk(rows)) {
      throw new Error(`Matchup payload for hero ${hero.id} is malformed; refusing to cache it`);
    }
    await writeFileAtomic(cacheFile, JSON.stringify(rows));
    await recordFetch(`matchups_${hero.id}.json`);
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
    url: cdnImageUrl(hero.img, CDN),
    fallback: cdnImageUrl(hero.img, CDN_FALLBACK),
    dest: path.join(HERO_DIR, portrait),
    label: `portrait ${portrait}`,
  });
  imageJobs.push({
    url: cdnImageUrl(hero.icon, CDN),
    fallback: cdnImageUrl(hero.icon, CDN_FALLBACK),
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
const skippedReferencedAbilities = [];
const orderedAbilityEntries = [
  ...Object.entries(abilityConstants).filter(([key]) => heroSkillKeys.has(key)),
  ...Object.entries(abilityConstants).filter(([key]) => !heroSkillKeys.has(key)),
];
for (const [key, ability] of orderedAbilityEntries) {
  if (!ability?.dname) continue;
  const normalized = normalizeAbilityName(ability.dname);
  const isReferenced = Boolean(normalized) && referencedAbilities.has(normalized);
  const isSharedNameOwnerVariant = seenAbilityNames.has(normalized) && heroSkillKeys.has(key);
  if (!isReferenced || (seenAbilityNames.has(normalized) && !isSharedNameOwnerVariant)) continue;
  // Validate BEFORE marking the name seen: an invalid first entry must not
  // block a later valid entry for the same referenced ability.
  if (!ability.img) {
    skippedReferencedAbilities.push(`${ability.dname} (${key}): no image path upstream`);
    continue;
  }
  if (/generic|hidden|special_bonus|empty/i.test(key) || /generic|hidden|special bonus|empty/i.test(ability.dname)) {
    skippedReferencedAbilities.push(`${ability.dname} (${key}): filtered as generic/hidden`);
    continue;
  }
  const cleanImg = String(ability.img).split('?')[0];
  const filename = safeImageFilename(cleanImg);
  if (!filename) {
    skippedReferencedAbilities.push(`${ability.dname} (${key}): unsafe image filename ${ability.img}`);
    continue;
  }
  let abilityUrl;
  let abilityFallback;
  try {
    abilityUrl = cdnImageUrl(cleanImg, CDN);
    abilityFallback = cdnImageUrl(cleanImg, CDN_FALLBACK);
  } catch (error) {
    skippedReferencedAbilities.push(`${ability.dname} (${key}): ${error.message}`);
    continue;
  }
  seenAbilityNames.add(normalized);
  abilityImages[key] = cleanImg;
  imageJobs.push({
    url: abilityUrl,
    fallback: abilityFallback,
    dest: path.join(ABILITY_DIR, filename),
    label: `ability ${filename}`,
  });
}

if (skippedReferencedAbilities.length > 0) {
  console.warn(
    `  ${skippedReferencedAbilities.length} referenced abilit${skippedReferencedAbilities.length === 1 ? 'y' : 'ies'} skipped (no icon will ship for them):\n    ${skippedReferencedAbilities.join('\n    ')}`,
  );
}

// Duplicate destinations (including case-only collisions, which overwrite
// each other on Windows) must fail before any download: two heroes mapping
// to one filename would silently shadow a portrait and prune would then
// delete the real file as unreferenced.
{
  const destOwners = new Map();
  const dedupedJobs = [];
  for (const job of imageJobs) {
    const destKey = job.dest.toLowerCase();
    const existing = destOwners.get(destKey);
    if (existing) {
      if (existing.url !== job.url || existing.dest !== job.dest) {
        throw new Error(
          `Duplicate image destination ${path.relative(ROOT, job.dest)} for "${existing.label}" and "${job.label}"; refusing to let one image shadow the other`,
        );
      }
      continue; // identical job listed twice
    }
    destOwners.set(destKey, job);
    dedupedJobs.push(job);
  }
  imageJobs.length = 0;
  imageJobs.push(...dedupedJobs);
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
    retrievedAt: (oldestSourceAt ?? new Date()).toISOString(),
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
if (reusedCache && !REFRESH) {
  console.warn(
    `  NOTE: cached source material was reused; retrievedAt is the oldest cache timestamp (${raw.source.retrievedAt}), not today. Use --refresh / REFRESH_CACHE=1 for a fresh pull.`,
  );
}
await writeFileAtomic(path.join(CACHE, 'raw.json'), JSON.stringify(raw));

// Prune only after raw.json is safely written: a failed run must not
// delete images the previous good dataset still references.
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
// Shrink guard: if the referenced set collapsed versus what is on disk, the
// upstream payload was degraded; pruning would delete committed assets.
// Refuse before deleting anything (a genuine mass rename needs a human).
for (const [dir, names] of referencedByDir) {
  const existing = (await readdir(dir, { withFileTypes: true }).catch(() => [])).filter(
    (entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.png'),
  ).length;
  if (existing > 20 && names.size < existing * 0.9) {
    throw new Error(
      `Referenced image set for ${path.relative(ROOT, dir)} shrank from ${existing} on disk to ${names.size}; refusing to prune (degraded upstream payload?). Re-run with a healthy payload, or prune manually if this shrink is intended.`,
    );
  }
}
for (const [dir, names] of referencedByDir) await pruneUnreferencedPngs(dir, names);

console.log('Done. Run `npm run data:build` to generate the typed dataset.');
