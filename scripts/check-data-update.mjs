#!/usr/bin/env node
/**
 * Lightweight daily check against OpenDota constants and heroStats.
 *
 * Determines whether a full `npm run data:update` is needed without pulling
 * all pairwise matchup endpoints unless patch, roster, abilities, sample
 * volume or dataset age crossed a meaningful threshold.
 */
import { realpathSync } from 'node:fs';
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const API = 'https://api.opendota.com/api';
const DEFAULT_MAX_AGE_DAYS = 7;
const DEFAULT_MIN_GROWTH_RATIO = 0.05;
const DEFAULT_MIN_ABS_PICK_DELTA = 1_000_000;

/**
 * Filter hero abilities with the exact same rules as `scripts/build-dataset.mjs`
 * so comparisons against `src/data/generated/heroes.json` never noise-trigger.
 */
export function extractDisplayAbilities(kit, abilityConstants) {
  if (!kit) return [];
  const seen = new Set();
  const out = [];
  for (const key of kit.abilities || []) {
    const raw = abilityConstants?.[key];
    const name = typeof raw === 'string' ? raw : raw?.dname;
    if (!name) continue;
    if (/generic|hidden|special bonus|empty/i.test(key) || /generic|hidden|special bonus|empty/i.test(name)) continue;
    if (name.endsWith(':') || /APPLICATION DAMAGE/i.test(name)) continue;
    if (seen.has(name)) continue;
    seen.add(name);
    out.push(name);
  }
  return out;
}

/**
 * Pure decision function shared by the CLI and unit tests.
 */
export function evaluateDataUpdate({
  dataset,
  localHeroes,
  localMeta,
  remote,
  now = new Date(),
  force = false,
  maxAgeDays = DEFAULT_MAX_AGE_DAYS,
  minPickGrowthRatio = DEFAULT_MIN_GROWTH_RATIO,
  minAbsPickDelta = DEFAULT_MIN_ABS_PICK_DELTA,
}) {
  const breakingReasons = [];
  const statsReasons = [];

  const patches = Array.isArray(remote.patches) ? remote.patches : [];
  // Select the latest patch by (release date, numeric id) instead of trusting
  // endpoint order. Note: letter patches (7.42a-style) never appear in this
  // endpoint at all, so they can only trigger review via roster/ability diffs.
  const latestPatchObj =
    [...patches].sort(
      (a, b) =>
        String(a?.date ?? '').localeCompare(String(b?.date ?? '')) || ((Number(a?.id) || 0) - (Number(b?.id) || 0)),
    ).at(-1) ?? null;
  const latestPatch = typeof latestPatchObj?.name === 'string' ? latestPatchObj.name : dataset.patch;
  const latestPatchReleased =
    typeof latestPatchObj?.date === 'string' ? latestPatchObj.date.slice(0, 10) : dataset.patchReleased;

  if (latestPatch && latestPatch !== dataset.patch) {
    breakingReasons.push(
      `New OpenDota patch detected: ${latestPatch} (released ${latestPatchReleased}; current dataset stats patch is ${dataset.patch}).`,
    );
  }

  const remoteHeroes = Object.values(remote.heroConstants || {});
  const localById = new Map(localHeroes.map((hero) => [hero.id, hero]));
  const remoteById = new Map(remoteHeroes.map((hero) => [hero.id, hero]));

  const addedHeroes = remoteHeroes
    .filter((hero) => !localById.has(hero.id))
    .map((hero) => hero.localized_name || hero.name);
  const removedHeroes = localHeroes
    .filter((hero) => !remoteById.has(hero.id))
    .map((hero) => hero.name);

  if (addedHeroes.length) {
    breakingReasons.push(`New hero(es) in OpenDota roster: ${addedHeroes.join(', ')}.`);
  }
  if (removedHeroes.length) {
    breakingReasons.push(`Hero(es) missing from OpenDota roster: ${removedHeroes.join(', ')}.`);
  }

  const cmChanged = [];
  const abilityRemoved = [];
  const abilityAdded = [];
  for (const remoteHero of remoteHeroes) {
    const localHero = localById.get(remoteHero.id);
    if (!localHero) continue;

    if (Boolean(remoteHero.cm_enabled) !== Boolean(localHero.cmEnabled)) {
      cmChanged.push(`${localHero.name} (${localHero.cmEnabled ? 'enabled -> disabled' : 'disabled -> enabled'})`);
    }

    if (remote.heroAbilities && remote.abilityConstants) {
      const nextAbilities = new Set(
        extractDisplayAbilities(remote.heroAbilities[remoteHero.name], remote.abilityConstants),
      );
      const localAbilities = new Set(localHero.abilities || []);
      const missing = [...localAbilities].filter((ability) => !nextAbilities.has(ability));
      const added = [...nextAbilities].filter((ability) => !localAbilities.has(ability));
      if (missing.length) abilityRemoved.push(`${localHero.name} (-${missing.join(', -')})`);
      if (added.length) abilityAdded.push(localHero.name);
    }
  }

  if (cmChanged.length) {
    breakingReasons.push(`Captains Mode pool changed: ${cmChanged.join(', ')}.`);
  }
  if (abilityRemoved.length) {
    const sample = abilityRemoved.slice(0, 8).join('; ');
    const extra = abilityRemoved.length > 8 ? ` (+${abilityRemoved.length - 8} more)` : '';
    breakingReasons.push(`Existing hero ability kit entries removed or renamed (${abilityRemoved.length}): ${sample}${extra}.`);
  }
  if (abilityAdded.length) {
    const sample = abilityAdded.slice(0, 8).join(', ');
    const extra = abilityAdded.length > 8 ? ` (+${abilityAdded.length - 8} more)` : '';
    statsReasons.push(`Additional hero ability entries published by OpenDota (${abilityAdded.length}): ${sample}${extra}.`);
  }

  const localPubPicks = localMeta.reduce((sum, row) => sum + (row.pubPicks || 0), 0);
  const remoteStats = Array.isArray(remote.heroStats) ? remote.heroStats : [];
  const remotePubPicks = remoteStats.reduce((sum, row) => sum + (row.pub_pick || 0), 0);
  const deltaPubPicks = remotePubPicks - localPubPicks;
  const absDelta = Math.abs(deltaPubPicks);
  const growthRatio = localPubPicks > 0 ? absDelta / localPubPicks : remotePubPicks > 0 ? 1 : 0;

  if (remoteStats.length > 0 && (growthRatio >= minPickGrowthRatio || absDelta >= minAbsPickDelta)) {
    const pct = (growthRatio * 100).toFixed(2);
    statsReasons.push(
      `OpenDota pub picks changed by ${deltaPubPicks >= 0 ? '+' : ''}${deltaPubPicks.toLocaleString('en-US')} (${pct}%, threshold ${(minPickGrowthRatio * 100).toFixed(0)}% / ${minAbsPickDelta.toLocaleString('en-US')}).`,
    );
  }

  const generatedMs = Date.parse(dataset.generatedAt);
  const ageDays = Number.isFinite(generatedMs)
    ? Math.max(0, (now.getTime() - generatedMs) / 86_400_000)
    : Infinity;
  if (ageDays >= maxAgeDays) {
    statsReasons.push(
      `Dataset age is ${Number.isFinite(ageDays) ? ageDays.toFixed(1) : 'unknown'} days (threshold ${maxAgeDays} days).`,
    );
  }

  if (force) {
    statsReasons.push('Manual refresh requested (`force_update=true`).');
  }

  const reasons = [...breakingReasons, ...statsReasons];
  const needsUpdate = reasons.length > 0;
  const breakingReviewNeeded = breakingReasons.length > 0;

  const lines = [
    `- **Dataset checked:** \`${dataset.id}\` (stats patch \`${dataset.patch}\`, verified game patch \`${dataset.gamePatch}\`)`,
    `- **Latest OpenDota patch:** \`${latestPatch}\` (released \`${latestPatchReleased}\`)`,
    `- **Public sample volume:** ${localPubPicks.toLocaleString('en-US')} -> ${remotePubPicks.toLocaleString('en-US')} (${deltaPubPicks >= 0 ? '+' : ''}${deltaPubPicks.toLocaleString('en-US')})`,
    `- **Dataset age:** ${Number.isFinite(ageDays) ? ageDays.toFixed(1) : 'unknown'} days`,
    '',
    needsUpdate ? '### Triggers' : '### Result',
    ...(reasons.length ? reasons.map((reason) => `- ${reason}`) : ['- No update required right now.']),
  ];

  return {
    needsUpdate,
    breakingReviewNeeded,
    reasons,
    breakingReasons,
    statsReasons,
    latestPatch,
    latestPatchReleased,
    localPubPicks,
    remotePubPicks,
    deltaPubPicks,
    ageDays: Number.isFinite(ageDays) ? Number(ageDays.toFixed(2)) : null,
    reportMarkdown: lines.join('\n'),
  };
}

/**
 * Values written to $GITHUB_OUTPUT come from a remote payload (patch names);
 * a embedded newline would forge additional step outputs that downstream
 * gating (auto-merge!) trusts. Collapse CR/LF before writing.
 */
export function sanitizeGithubOutputValue(value) {
  return String(value ?? '').replace(/[\r\n]+/g, '_');
}

const MAX_JSON_BYTES = 25_000_000;

async function readJsonCapped(response) {
  const contentType = response.headers.get('content-type') ?? '';
  if (contentType && !contentType.toLowerCase().includes('json')) {
    await response.body?.cancel().catch(() => {});
    throw new Error(`Unexpected content-type "${contentType}" for ${response.url}`);
  }
  if (!response.body) {
    const text = await response.text();
    if (text.length > MAX_JSON_BYTES) throw new Error(`JSON from ${response.url} exceeds ${MAX_JSON_BYTES} bytes`);
    return JSON.parse(text);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX_JSON_BYTES) {
      await reader.cancel().catch(() => {});
      throw new Error(`JSON from ${response.url} exceeds ${MAX_JSON_BYTES} bytes`);
    }
    text += decoder.decode(value, { stream: true });
  }
  text += decoder.decode();
  return JSON.parse(text);
}

async function fetchJson(url, retries = 3) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: { 'User-Agent': 'NaaB-Smurf-Draft-Lab/1.0 (daily dataset check)' },
        signal: AbortSignal.timeout(30_000),
      });
      if (new URL(response.url).hostname !== 'api.opendota.com') {
        await response.body?.cancel().catch(() => {});
        throw new Error(`Refusing response from unapproved host after redirects: ${new URL(response.url).hostname}`);
      }
      if (response.status === 429) {
        const retryAfter = Number(response.headers.get('retry-after'));
        const err = new Error(`HTTP 429 for ${url}`);
        err.status = 429;
        err.waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter * 1000, 60_000) : 60_000;
        throw err;
      }
      if (!response.ok) {
        const err = new Error(`HTTP ${response.status} for ${url}`);
        err.status = response.status;
        throw err;
      }
      return await readJsonCapped(response);
    } catch (error) {
      lastError = error;
      const retryable = error.status === undefined || error.status === 429 || error.status >= 500;
      if (!retryable || attempt === retries) throw error;
      const wait = error.waitMs ?? 1500 * (attempt + 1);
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
  throw lastError;
}

function parseCliArgs(argv) {
  const args = { githubOutput: '', report: '', force: false };
  // Fail loudly on bad usage: silently ignoring a typo'd flag (or a missing
  // value) would make the daily workflow read "no update needed" forever.
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--github-output' || arg === '--report') {
      const value = argv[++i];
      if (!value) throw new Error(`Missing value for ${arg}`);
      if (arg === '--github-output') args.githubOutput = value;
      else args.report = value;
    } else if (arg === '--force') {
      args.force = true;
    } else {
      throw new Error(`Unknown argument: ${arg}. Usage: --github-output <file> --report <file> [--force]`);
    }
  }
  if (String(process.env.FORCE_UPDATE).toLowerCase() === 'true') args.force = true;
  return args;
}

async function runCli() {
  const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const GEN = path.join(ROOT, 'src', 'data', 'generated');
  const args = parseCliArgs(process.argv.slice(2));

  const [dataset, localHeroes, localMeta] = await Promise.all([
    readFile(path.join(GEN, 'dataset.json'), 'utf8').then(JSON.parse),
    readFile(path.join(GEN, 'heroes.json'), 'utf8').then(JSON.parse),
    readFile(path.join(GEN, 'meta.json'), 'utf8').then(JSON.parse),
  ]);

  const [patches, heroConstants, heroAbilities, abilityConstants, heroStats] = await Promise.all([
    fetchJson(`${API}/constants/patch`),
    fetchJson(`${API}/constants/heroes`),
    fetchJson(`${API}/constants/hero_abilities`),
    fetchJson(`${API}/constants/abilities`),
    fetchJson(`${API}/heroStats`),
  ]);

  const result = evaluateDataUpdate({
    dataset,
    localHeroes,
    localMeta,
    remote: { patches, heroConstants, heroAbilities, abilityConstants, heroStats },
    force: args.force,
  });

  console.log(result.reportMarkdown);

  if (args.report) {
    await mkdir(path.dirname(args.report), { recursive: true });
    await writeFile(args.report, `${result.reportMarkdown}\n`, 'utf8');
  }

  if (args.githubOutput) {
    const lines = [
      `needs_update=${result.needsUpdate}`,
      `breaking_review_needed=${result.breakingReviewNeeded}`,
      `latest_patch=${sanitizeGithubOutputValue(result.latestPatch)}`,
      `latest_patch_released=${sanitizeGithubOutputValue(result.latestPatchReleased)}`,
    ];
    await appendFile(args.githubOutput, `${lines.join('\n')}\n`, 'utf8');
  }
}

const isEntrypoint = (() => {
  if (!process.argv[1]) return false;
  try {
    // realpath on both sides so a symlinked invocation (macOS /tmp ->
    // /private/tmp) cannot silently no-op and read as "no update needed".
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
  }
})();

if (isEntrypoint) {
  await runCli();
}
