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
import { mkdir, readFile, writeFile, access } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const CACHE = path.join(ROOT, 'data', 'cache');
const HERO_DIR = path.join(ROOT, 'public', 'heroes');
const ICON_DIR = path.join(HERO_DIR, 'icons');
const API = 'https://api.opendota.com/api';
const CDN = 'https://cdn.cloudflare.steamstatic.com';
const PATCH = process.env.DOTA_PATCH || '7.42';
const CONCURRENCY = Number(process.env.FETCH_CONCURRENCY || 6);
const REFRESH = process.env.REFRESH_CACHE === '1' || process.argv.includes('--refresh');

await mkdir(CACHE, { recursive: true });
await mkdir(ICON_DIR, { recursive: true });

const exists = async (file) => {
  try {
    await access(file, fsConstants.F_OK);
    return true;
  } catch {
    return false;
  }
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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
        const cooldownMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 62_000;
        const err = new Error(`HTTP 429 for ${url}`);
        err.waitMs = cooldownMs;
        throw err;
      }
      if (response.status >= 500) {
        throw new Error(`HTTP ${response.status} for ${url}`);
      }
      if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
      const remHeader = response.headers.get('x-rate-limit-remaining-minute');
      const remainingMin = remHeader !== null ? Number(remHeader) : NaN;
      if (Number.isFinite(remainingMin) && remainingMin <= 2) {
        console.log('  OpenDota minute quota nearly exhausted; pausing 62s...');
        await sleep(62_000);
      }
      return await response.json();
    } catch (error) {
      lastError = error;
      const wait = error.waitMs ?? 1500 * (attempt + 1) ** 2;
      console.warn(`  retry ${attempt + 1}/${retries} in ${wait}ms: ${error.message}`);
      await sleep(wait);
    }
  }
  throw lastError;
}

async function download(url, destination) {
  if (await exists(destination)) return false;
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status} downloading ${url}`);
  const buffer = Buffer.from(await response.arrayBuffer());
  await writeFile(destination, buffer);
  return true;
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
    console.log(`  cache ${name}`);
    return JSON.parse(await readFile(file, 'utf8'));
  }
  const data = await getJson(url);
  await writeFile(file, JSON.stringify(data));
  return data;
}

console.log('NaaB Smurf data pipeline');
console.log('1/5 roster + ability constants');
const heroConstants = await cachedJson('heroes.json', `${API}/constants/heroes`);
const heroAbilities = await cachedJson('hero_abilities.json', `${API}/constants/hero_abilities`);
const abilityConstants = await cachedJson('abilities.json', `${API}/constants/abilities`);
const heroes = Object.values(heroConstants).sort((a, b) => a.localized_name.localeCompare(b.localized_name));
console.log(`  ${heroes.length} heroes`);

console.log('2/5 public meta');
const heroStats = await cachedJson('hero_stats.json', `${API}/heroStats`);

console.log('3/5 pairwise matchups (rate limited, resumable)');
let fetched = 0;
const matchups = {};
for (const hero of heroes) {
  const cacheFile = path.join(CACHE, `matchups_${hero.id}.json`);
  let rows;
  if (!REFRESH && (await exists(cacheFile))) {
    rows = JSON.parse(await readFile(cacheFile, 'utf8'));
  } else {
    rows = await getJson(`${API}/heroes/${hero.id}/matchups`);
    await writeFile(cacheFile, JSON.stringify(rows));
    fetched += 1;
    process.stdout.write(`  fetched ${hero.localized_name} (${fetched}/${heroes.length} downloaded)\n`);
    // OpenDota's free tier allows ~60 requests/minute.
    await sleep(1100);
  }
  matchups[hero.id] = rows
    .filter((row) => row.games_played > 0 && row.hero_id !== hero.id)
    .map((row) => ({ opp: row.hero_id, games: row.games_played, wins: row.wins }))
    .sort((a, b) => b.games - a.games);
}
console.log(`  ${Object.keys(matchups).length} matchup tables ready`);

console.log('4/5 hero portraits + icons');
const imageJobs = [];
for (const hero of heroes) {
  const portrait = hero.img.split('?')[0].split('/').pop();
  const icon = hero.icon.split('?')[0].split('/').pop();
  imageJobs.push({
    url: `${CDN}${hero.img.split('?')[0]}`,
    dest: path.join(HERO_DIR, portrait),
    label: `portrait ${portrait}`,
  });
  imageJobs.push({
    url: `${CDN}${hero.icon.split('?')[0]}`,
    dest: path.join(ICON_DIR, icon),
    label: `icon ${icon}`,
  });
}
let downloaded = 0;
await mapLimit(imageJobs, CONCURRENCY, async (job) => {
  try {
    if (await download(job.url, job.dest)) downloaded += 1;
  } catch (error) {
    console.warn(`  image failed: ${job.label}: ${error.message}`);
  }
});
console.log(`  ${downloaded} images downloaded, ${imageJobs.length - downloaded} already cached`);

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
  heroAbilities,
};
await writeFile(path.join(CACHE, 'raw.json'), JSON.stringify(raw));
console.log('Done. Run `npm run data:build` to generate the typed dataset.');
