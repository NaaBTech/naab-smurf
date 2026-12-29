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
  if (!kit || typeof kit !== 'object' || !Array.isArray(kit.abilities)) return [];
  const seen = new Set();
  const out = [];
  for (const key of kit.abilities) {
    if (typeof key !== 'string') continue;
    const raw = abilityConstants?.[key];
    const name = typeof raw === 'string' ? raw : raw?.dname;
    if (typeof name !== 'string' || !name) continue;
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
/**
 * Remote strings land in a Markdown report that becomes a PR/issue body.
 * Strip anything that could break out of the list item, forge a heading,
 * ping a user/team, or inject HTML/links.
 */
export function sanitizeReportText(value) {
  return String(value ?? '')
    // Control/bidi stripping is intentional here (report injection guard).
    // oxlint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, ' ')
    .replace(/[\r\n]+/g, ' ')
    .replace(/[`<>[\]()]/g, '')
    .replace(/@/g, '@\u200b')
    .replace(/^\s*[#>-]+\s*/, '')
    .trim()
    .slice(0, 120);
}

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
  // Null/garbage entries anywhere upstream must fail closed with a breaking
  // reason, never crash the check (a crash reads as "no update" downstream
  // if the workflow step is ever made non-blocking).
  remote = remote && typeof remote === 'object' ? remote : {};
  localHeroes = Array.isArray(localHeroes) ? localHeroes.filter((hero) => hero && typeof hero === 'object') : [];
  localMeta = Array.isArray(localMeta) ? localMeta.filter((row) => row && typeof row === 'object') : [];

  const patches = Array.isArray(remote.patches) ? remote.patches : [];
  // Fail closed: a malformed/degraded upstream payload must trigger manual
  // review, never read as "no update needed" (or auto-merge downstream).
  if (!Array.isArray(remote.patches) || remote.patches.length === 0) {
    breakingReasons.push('OpenDota patch list missing or empty; manual review required.');
  }
  if (!remote.heroConstants || typeof remote.heroConstants !== 'object' || Object.keys(remote.heroConstants).length === 0) {
    breakingReasons.push('OpenDota hero constants missing or empty; manual review required.');
  }
  if (!Array.isArray(remote.heroStats) || remote.heroStats.length === 0) {
    breakingReasons.push('OpenDota heroStats missing or empty; manual review required.');
  } else if (
    remote.heroStats.some(
      (row) =>
        !row ||
        typeof row !== 'object' ||
        !Number.isInteger(row.id) ||
        row.id <= 0 ||
        !Number.isInteger(row.pub_pick) ||
        row.pub_pick < 0 ||
        !Number.isInteger(row.pub_win) ||
        row.pub_win < 0 ||
        row.pub_win > row.pub_pick,
    ) ||
    new Set(remote.heroStats.map((row) => row?.id)).size !== remote.heroStats.length
  ) {
    breakingReasons.push('OpenDota heroStats contains invalid/duplicate ids or pub_pick/pub_win values; manual review required.');
  }
  if (
    !remote.heroAbilities ||
    typeof remote.heroAbilities !== 'object' ||
    Object.keys(remote.heroAbilities).length === 0 ||
    !remote.abilityConstants ||
    typeof remote.abilityConstants !== 'object' ||
    Object.keys(remote.abilityConstants).length === 0
  ) {
    // Without both ability payloads the kit diff below silently no-ops and a
    // renamed/removed ability would never trigger review.
    breakingReasons.push('OpenDota heroAbilities/abilityConstants missing or empty; manual review required.');
  }
  if (patches.some((patch) => !patch || typeof patch !== 'object')) {
    breakingReasons.push('OpenDota patch list contains malformed entries; manual review required.');
  }
  // Select the latest patch by (release date, numeric id) instead of trusting
  // endpoint order. Note: letter patches (7.42a-style) never appear in this
  // endpoint at all, so they can only trigger review via roster/ability diffs.
  const latestPatchObj =
    [...patches].sort(
      (a, b) =>
        String(a?.date ?? '').localeCompare(String(b?.date ?? '')) || ((Number(a?.id) || 0) - (Number(b?.id) || 0)),
    ).at(-1) ?? null;
  const latestPatch =
    typeof latestPatchObj?.name === 'string' && /^\d+\.\d+[a-z]?$/.test(latestPatchObj.name)
      ? latestPatchObj.name
      : dataset.patch;
  if (latestPatchObj && latestPatch === dataset.patch && latestPatchObj.name !== dataset.patch) {
    breakingReasons.push('OpenDota latest patch name is malformed; manual review required.');
  }
  const rawPatchDate = typeof latestPatchObj?.date === 'string' ? latestPatchObj.date.slice(0, 10) : '';
  const patchDateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(rawPatchDate);
  const patchDateValid =
    patchDateMatch !== null &&
    (() => {
      const date = new Date(Date.UTC(+patchDateMatch[1], +patchDateMatch[2] - 1, +patchDateMatch[3]));
      return (
        date.getUTCFullYear() === +patchDateMatch[1] &&
        date.getUTCMonth() === +patchDateMatch[2] - 1 &&
        date.getUTCDate() === +patchDateMatch[3]
      );
    })();
  if (latestPatchObj && !patchDateValid) {
    breakingReasons.push('OpenDota latest patch release date is malformed; manual review required.');
  }
  // Only a validated calendar date (or the shipped fallback) may reach the
  // Markdown report / GitHub outputs; raw remote text never does.
  const latestPatchReleased = patchDateValid ? rawPatchDate : dataset.patchReleased;

  if (latestPatch && latestPatch !== dataset.patch) {
    breakingReasons.push(
      `New OpenDota patch detected: ${latestPatch} (released ${latestPatchReleased}; current dataset stats patch is ${dataset.patch}).`,
    );
  }

  const remoteHeroEntries = Object.values(remote.heroConstants || {});
  if (remoteHeroEntries.some((hero) => !hero || typeof hero !== 'object')) {
    breakingReasons.push('OpenDota hero constants contain malformed entries; manual review required.');
  }
  const remoteHeroes = remoteHeroEntries.filter((hero) => hero && typeof hero === 'object');
  const remoteIds = remoteHeroes.map((hero) => hero?.id);
  if (remoteIds.some((id) => !Number.isInteger(id) || id <= 0) || new Set(remoteIds).size !== remoteIds.length) {
    breakingReasons.push('OpenDota hero constants contain invalid or duplicate hero ids; manual review required.');
  }
  const localById = new Map(localHeroes.map((hero) => [hero.id, hero]));
  const remoteById = new Map(remoteHeroes.map((hero) => [hero.id, hero]));

  const addedHeroes = remoteHeroes
    .filter((hero) => !localById.has(hero.id))
    .map((hero) => sanitizeReportText(hero.localized_name || hero.name));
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
  const identityChanged = [];
  const abilityRemoved = [];
  const abilityAdded = [];
  for (const remoteHero of remoteHeroes) {
    const localHero = localById.get(remoteHero.id);
    if (!localHero) continue;

    if (typeof remoteHero.cm_enabled !== 'boolean') {
      identityChanged.push(`${localHero.name} (cm_enabled is not a boolean upstream)`);
    } else if (remoteHero.cm_enabled !== Boolean(localHero.cmEnabled)) {
      cmChanged.push(`${localHero.name} (${localHero.cmEnabled ? 'enabled -> disabled' : 'disabled -> enabled'})`);
    }
    // Identity fields the shipped dataset renders: a rename, attribute or
    // image-path change must trigger review, not slip past the daily check.
    const remoteSlug = typeof remoteHero.name === 'string' ? remoteHero.name.replace('npc_dota_hero_', '') : '';
    const remotePortrait = typeof remoteHero.img === 'string' ? `heroes/${remoteHero.img.split(/[\\/]/).pop()?.split('?')[0]}` : '';
    const remoteIcon = typeof remoteHero.icon === 'string' ? `heroes/icons/${remoteHero.icon.split(/[\\/]/).pop()?.split('?')[0]}` : '';
    if (
      remoteHero.localized_name !== localHero.name ||
      remoteSlug !== localHero.slug ||
      remoteHero.primary_attr !== localHero.attr ||
      remoteHero.attack_type !== localHero.attack ||
      remotePortrait !== localHero.portrait ||
      remoteIcon !== localHero.icon
    ) {
      identityChanged.push(localHero.name);
    }

    if (remote.heroAbilities && remote.abilityConstants) {
      const nextAbilities = new Set(
        extractDisplayAbilities(remote.heroAbilities[remoteHero.name], remote.abilityConstants),
      );
      const localAbilities = new Set(localHero.abilities || []);
      const missing = [...localAbilities].filter((ability) => !nextAbilities.has(ability));
      const added = [...nextAbilities].filter((ability) => !localAbilities.has(ability));
      if (missing.length) abilityRemoved.push(`${localHero.name} (-${missing.map(sanitizeReportText).join(', -')})`);
      if (added.length) abilityAdded.push(localHero.name);
    }
  }

  if (cmChanged.length) {
    breakingReasons.push(`Captains Mode pool changed: ${cmChanged.join(', ')}.`);
  }
  if (identityChanged.length) {
    const sample = identityChanged.slice(0, 8).join(', ');
    const extra = identityChanged.length > 8 ? ` (+${identityChanged.length - 8} more)` : '';
    breakingReasons.push(`Hero identity fields changed upstream (name/slug/attr/attack/image/cm_enabled type) (${identityChanged.length}): ${sample}${extra}.`);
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
  const remotePubPicks = remoteStats.reduce((sum, row) => sum + (Number.isInteger(row?.pub_pick) ? row.pub_pick : 0), 0);
  const deltaPubPicks = remotePubPicks - localPubPicks;
  const absDelta = Math.abs(deltaPubPicks);
  const growthRatio = localPubPicks > 0 ? absDelta / localPubPicks : remotePubPicks > 0 ? 1 : 0;

  if (remoteStats.length > 0 && (growthRatio >= minPickGrowthRatio || absDelta >= minAbsPickDelta)) {
    const pct = (growthRatio * 100).toFixed(2);
    statsReasons.push(
      `OpenDota pub picks changed by ${deltaPubPicks >= 0 ? '+' : ''}${deltaPubPicks.toLocaleString('en-US')} (${pct}%, threshold ${(minPickGrowthRatio * 100).toFixed(0)}% / ${minAbsPickDelta.toLocaleString('en-US')}).`,
    );
  }

  // Age measures data freshness, so it runs from when the source material
  // was retrieved, not when the dataset files were generated from cache.
  const generatedMs = Date.parse(dataset.sourceRetrievedAt ?? dataset.generatedAt);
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
    const err = new Error(`Unexpected content-type "${contentType}" for ${response.url}`);
    err.nonRetryable = true;
    throw err;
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

/** Manual redirects with an https host allowlist, checked BEFORE each hop
 * is requested (same contract as scripts/fetch-data.mjs): following a
 * redirect first and checking response.url afterwards would already have
 * issued the request to the unapproved host. */
async function fetchAllowed(url, options = {}) {
  let current = url;
  for (let hop = 0; hop <= 3; hop += 1) {
    const parsed = new URL(current);
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'api.opendota.com' || parsed.username || parsed.password || (parsed.port !== '' && parsed.port !== '443')) {
      const err = new Error(`Refusing request to unapproved URL: ${current}`);
      err.nonRetryable = true;
      throw err;
    }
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

async function fetchJson(url, retries = 3) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const response = await fetchAllowed(url, {
        headers: { 'User-Agent': 'NaaB-Smurf-Draft-Lab/1.0 (daily dataset check)' },
        signal: AbortSignal.timeout(30_000),
      });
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
      try {
        return await readJsonCapped(response);
      } catch (error) {
        if (error instanceof SyntaxError) error.nonRetryable = true;
        throw error;
      }
    } catch (error) {
      lastError = error;
      const retryable = !error.nonRetryable && (error.status === undefined || error.status === 429 || error.status >= 500);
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
      if (!value || value.startsWith('--')) throw new Error(`Missing value for ${arg}`);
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
