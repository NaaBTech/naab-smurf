#!/usr/bin/env node
/**
 * Docs/dataset consistency guard.
 *
 * Anchored values in the README snapshot table, HANDOVER §5, the
 * data-pipeline current-snapshot line and the cPanel checklist are derived
 * from src/data/generated/dataset.json + matchups.json (median and >=300
 * counts are recomputed from the matchup table, not trusted from prose).
 *
 *   node scripts/check-docs.mjs           # --check (default): fail on drift
 *   node scripts/check-docs.mjs --write   # rewrite anchored values in place
 *
 * Beyond the anchors it enforces the drift rules that bit this repo before:
 * non-current dataset IDs in anchored files must be allowlisted historical
 * references, upload lists must name the full asset set, AGENTS/HANDOVER
 * must mention every route, no stale "no sitemap" claim, and no exact
 * test-count / bundle-size figures in current-facing prose (they go stale
 * on the next commit; dated historical sections of the testing report are
 * exempt). Dependency-free on purpose.
 */
import { realpathSync } from 'node:fs';
import { lstat, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Historical dataset IDs allowed in anchored files (labelled as such). */
export const HISTORICAL_DATASET_IDS = {
  'docs/architecture/data-pipeline.md': new Set(['naab-2026.11.23']),
  'docs/research/data-source-evaluation.md': new Set(['naab-2026.11.23']),
};

export function formatCount(value) {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function medianOf(values) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function formatMedian(value) {
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 10) / 10);
}

/** Exact test-count / bundle-size figures that must not be pinned in prose. */
export const STALE_FIGURE_PATTERNS = [
  { label: 'exact test count', regex: /\b\d[\d,]*\s+(?:passing\s+|unit\s+|component\s+)?tests\b/i },
  { label: 'exact test-file count', regex: /\b\d[\d,]*\s+test files\b/i },
  { label: 'exact tests-across-files count', regex: /\btests?\s+(?:across|in)\s+\d[\d,]*\s+files\b/i },
  { label: 'exact tests: N count', regex: /\btests?\s*:\s*\d[\d,]*\b/i },
  { label: 'exact bundle size', regex: /\b\d+(?:\.\d+)?\s*(?:kB|KB|MB)\b/ },
  { label: 'exact gzip size', regex: /\bgzip(?:ped)?\s+\d+(?:\.\d+)?\s*(?:kB|KB|MB)\b/i },
];

export function findStaleFigures(text) {
  const found = [];
  for (const { label, regex } of STALE_FIGURE_PATTERNS) {
    const match = regex.exec(text);
    if (match) found.push(`${label}: "${match[0]}"`);
  }
  return found;
}

/** Org consistency (NaaBTech standard): README brand logo + footer, package metadata. */
export function findOrgConsistencyProblems(readme, pkg, hasEditorconfig) {
  const problems = [];
  for (const required of [
    'srcset="assets/brand/logo-dark.svg"',
    'src="assets/brand/logo-light.svg" alt="NaaB Smurf" width="520"',
    'Part of [NaaB Tech](https://github.com/NaaBTech)',
  ]) {
    if (!readme.includes(required)) problems.push(`README.md: org consistency missing "${required}"`);
  }
  if (pkg.author !== 'NaaB Tech') problems.push('package.json: author must be "NaaB Tech"');
  if (pkg.repository?.url !== 'https://github.com/NaaBTech/naab-smurf.git') {
    problems.push('package.json: repository.url must be the NaaBTech/naab-smurf repo');
  }
  if (!hasEditorconfig) problems.push('.editorconfig: missing (org hygiene standard)');
  return problems;
}

function anchorsFor(values) {
  const row = (label) => new RegExp(`^(\\| ${label} \\| )(.+?)( \\|)$`, 'm');
  return [
    // README verified snapshot table
    { file: 'README.md', label: 'dataset id', regex: /^(\| Dataset \| `)(naab-[\d.]+)(` \(statistics\) \|)$/m, expected: values.id },
    { file: 'README.md', label: 'source retrieved', regex: row('Source retrieved'), expected: values.retrievedAt },
    { file: 'README.md', label: 'heroes/CM', regex: row('Heroes / CM pool'), expected: values.heroesCm },
    { file: 'README.md', label: 'directions', regex: row('Directional matchup rows'), expected: values.directions },
    { file: 'README.md', label: 'games', regex: row('Matchup games represented'), expected: values.games },
    { file: 'README.md', label: 'pairs >=50', regex: row('Pairs with >= 50 games'), expected: values.pairs50 },
    { file: 'README.md', label: 'median', regex: row('Median games per direction'), expected: values.median },
    { file: 'README.md', label: 'directions >=300', regex: row('Directions with >= 300 games'), expected: values.ge300 },
    {
      file: 'README.md',
      label: 'retrieved date in prose',
      regex: /(statistics are a separate snapshot: retrieved on \*\*)(\d{4}-\d{2}-\d{2})(\*\*)/,
      expected: values.retrievedDate,
    },
    {
      file: 'README.md',
      label: 'statistical patch row',
      regex: /^(\| Statistical patch \| `)([\d.]+[a-z]?)(` \(released )(\d{4}-\d{2}-\d{2})(\).*)$/m,
      expected: [values.patch, values.patchReleased],
    },
    {
      file: 'README.md',
      label: 'game version row',
      regex: /^(\| Game version \| `)([\d.]+[a-z]?)(` \(released )(\d{4}-\d{2}-\d{2})([^|]*reviewed )(\d{4}-\d{2}-\d{2})(\).*)$/m,
      expected: [values.gamePatch, values.gamePatchReleased, values.patchVerifiedAt],
    },
    {
      file: 'README.md',
      label: 'hero picker count',
      regex: /(Hero picker\*\* — )(\d+)( heroes \()(\d+)( Captains Mode enabled\))/,
      expected: [values.heroes, values.cmHeroes],
    },
    // HANDOVER §5 table + prose
    { file: 'docs/HANDOVER.md', label: 'dataset id', regex: /^(\| Dataset ID \| `)(naab-[\d.]+)(` \|)$/m, expected: values.id },
    { file: 'docs/HANDOVER.md', label: 'source retrieved', regex: row('Source retrieved'), expected: values.retrievedDate },
    { file: 'docs/HANDOVER.md', label: 'heroes/CM', regex: row('Heroes / CM pool'), expected: values.heroesCm },
    { file: 'docs/HANDOVER.md', label: 'directions', regex: row('Directional matchup rows'), expected: values.directions },
    { file: 'docs/HANDOVER.md', label: 'games', regex: row('Matchup games'), expected: values.games },
    { file: 'docs/HANDOVER.md', label: 'pairs >=50', regex: row('Pairs with >= 50 games'), expected: values.pairs50 },
    { file: 'docs/HANDOVER.md', label: 'median', regex: row('Median games per direction'), expected: values.median },
    { file: 'docs/HANDOVER.md', label: 'directions >=300', regex: row('Directions with >= 300 games'), expected: values.ge300 },
    {
      file: 'docs/HANDOVER.md',
      label: 'retrieved date in prose',
      regex: /(the `)(\d{4}-\d{2}-\d{2})(` pull blends)/,
      expected: values.retrievedDate,
    },
    {
      file: 'docs/HANDOVER.md',
      label: 'statistical patch row',
      regex: /^(\| Statistical patch \| `)([\d.]+[a-z]?)(`, released )(\d{4}-\d{2}-\d{2})(.*)$/m,
      expected: [values.patch, values.patchReleased],
    },
    {
      file: 'docs/HANDOVER.md',
      label: 'game version row',
      regex: /^(\| Game version \| `)([\d.]+[a-z]?)(`, released \*\*)(\d{4}-\d{2}-\d{2})(.*)$/m,
      expected: [values.gamePatch, values.gamePatchReleased],
    },
    {
      file: 'docs/HANDOVER.md',
      label: 'curated review row',
      regex: /^(\| Curated\/patch review \| \*\*)(\d{4}-\d{2}-\d{2})(\*\*.*)$/m,
      expected: values.patchVerifiedAt,
    },
    // data-pipeline current-snapshot line
    {
      file: 'docs/architecture/data-pipeline.md',
      label: 'current snapshot line',
      regex:
        /^(- Current shipped snapshot \(`)(naab-[\d.]+)(`\): )([\d,]+)( directions, )([\d,]+)( game entries, )([\d,]+)( directions with ≥50 games, median )([\d.]+)( games per direction, )([\d,]+)( directions with ≥300 games\.)/m,
      expected: [
        values.id,
        values.directions,
        values.games,
        values.pairs50,
        values.median,
        values.ge300,
      ],
    },
    // cPanel verification checklist
    {
      file: 'docs/deployment/cpanel-deployment.md',
      label: 'dataset id',
      regex: /(dataset `)(naab-[\d.]+)(`, statistical patch)/,
      expected: values.id,
    },
    {
      file: 'docs/deployment/cpanel-deployment.md',
      label: 'game version in checklist',
      regex: /(game version \*\*)([\d.]+[a-z]?)(\*\*, dataset `)/,
      expected: values.gamePatch,
    },
    {
      file: 'docs/deployment/cpanel-deployment.md',
      label: 'statistical patch in checklist',
      regex: /(statistical patch \*\*)([\d.]+[a-z]?)( rolling\*\*)/,
      expected: values.patch,
    },
    {
      file: 'docs/deployment/cpanel-deployment.md',
      label: 'retrieval date',
      regex: /(the )(\d{4}-\d{2}-\d{2})( retrieval date)/,
      expected: values.retrievedDate,
    },
  ];
}

const ANCHORED_FILES = [
  'README.md',
  'docs/HANDOVER.md',
  'docs/architecture/data-pipeline.md',
  'docs/deployment/cpanel-deployment.md',
  'docs/deployment-shared-hosting.md',
  'docs/research/data-source-evaluation.md',
];

const UPLOAD_LIST_FILES = [
  'docs/HANDOVER.md',
  'docs/deployment-shared-hosting.md',
  'docs/deployment/cpanel-deployment.md',
];
const UPLOAD_REQUIRED = ['abilities/', 'heroes/', 'assets/', 'index.html', '.htaccess', 'favicon.svg', 'favicon.ico', 'icon-192', 'icon-512', 'og-cover.png', 'robots.txt', 'site.webmanifest'];

async function runCli() {
  const args = process.argv.slice(2);
  for (const arg of args) {
    if (arg !== '--check' && arg !== '--write') {
      throw new Error(`Unknown argument: ${arg}. Usage: node scripts/check-docs.mjs [--check|--write]`);
    }
  }
  if (args.includes('--check') && args.includes('--write')) {
    throw new Error('Pass only one of --check / --write');
  }
  const write = args.includes('--write');

  const generated = path.join(ROOT, 'src', 'data', 'generated');
  const dataset = JSON.parse(await readFile(path.join(generated, 'dataset.json'), 'utf8'));
  const matchups = JSON.parse(await readFile(path.join(generated, 'matchups.json'), 'utf8'));
  const heroes = JSON.parse(await readFile(path.join(generated, 'heroes.json'), 'utf8'));

  const gamesPerDirection = Object.values(matchups).flatMap((rows) => rows.map((row) => row[1]));
  const recomputed = {
    directions: gamesPerDirection.length,
    games: gamesPerDirection.reduce((sum, games) => sum + games, 0),
    pairs50: gamesPerDirection.filter((games) => games >= 50).length,
    median: medianOf(gamesPerDirection),
    ge300: gamesPerDirection.filter((games) => games >= 300).length,
    heroes: heroes.length,
    cmHeroes: heroes.filter((hero) => hero.cmEnabled).length,
  };

  const problems = [];
  // dataset.json must agree with the table it summarises.
  for (const [field, actual] of [
    ['matchupDirections', recomputed.directions],
    ['totalMatchupGames', recomputed.games],
    ['pairsWith50Games', recomputed.pairs50],
    ['heroCount', recomputed.heroes],
    ['cmHeroCount', recomputed.cmHeroes],
  ]) {
    if (dataset[field] !== actual) {
      problems.push(`dataset.json ${field} is ${dataset[field]} but recomputed value is ${actual}`);
    }
  }

  const values = {
    id: dataset.id,
    patch: dataset.patch,
    patchReleased: dataset.patchReleased,
    gamePatch: dataset.gamePatch,
    gamePatchReleased: dataset.gamePatchReleased,
    patchVerifiedAt: dataset.patchVerifiedAt,
    heroes: String(recomputed.heroes),
    cmHeroes: String(recomputed.cmHeroes),
    retrievedAt: dataset.sourceRetrievedAt,
    retrievedDate: String(dataset.sourceRetrievedAt).slice(0, 10),
    heroesCm: `${recomputed.heroes} / ${recomputed.cmHeroes}`,
    directions: formatCount(recomputed.directions),
    games: formatCount(recomputed.games),
    pairs50: formatCount(recomputed.pairs50),
    median: formatMedian(recomputed.median),
    ge300: formatCount(recomputed.ge300),
  };

  const fileCache = new Map();
  const readDoc = async (file) => {
    if (!fileCache.has(file)) fileCache.set(file, await readFile(path.join(ROOT, file), 'utf8'));
    return fileCache.get(file);
  };

  // Anchored values: verify, or rewrite in --write mode.
  const dirty = new Set();
  for (const anchor of anchorsFor(values)) {
    let text = await readDoc(anchor.file);
    const matches = [...text.matchAll(new RegExp(anchor.regex.source, anchor.regex.flags.includes('g') ? anchor.regex.flags : `${anchor.regex.flags}g`))];
    if (matches.length !== 1) {
      problems.push(`${anchor.file}: anchor "${anchor.label}" matched ${matches.length} times (expected exactly 1)`);
      continue;
    }
    const expectedValues = Array.isArray(anchor.expected) ? anchor.expected : [anchor.expected];
    const actualValues = expectedValues.map((_, index) => matches[0][2 + index * 2]);
    if (actualValues.some((actual, index) => actual !== expectedValues[index])) {
      if (write) {
        text = text.replace(anchor.regex, (whole, ...groups) => {
          const parts = groups.slice(0, -2);
          expectedValues.forEach((expected, index) => {
            parts[1 + index * 2] = expected;
          });
          return parts.join('');
        });
        fileCache.set(anchor.file, text);
        dirty.add(anchor.file);
        console.log(`  updated ${anchor.file}: ${anchor.label} -> ${expectedValues.join(', ')}`);
      } else {
        problems.push(
          `${anchor.file}: ${anchor.label} is "${actualValues.join(', ')}", expected "${expectedValues.join(', ')}" (run: node scripts/check-docs.mjs --write)`,
        );
      }
    }
  }

  // Org consistency: brand logo/footer/metadata cannot drift back.
  {
    const pkg = JSON.parse(await readFile(path.join(ROOT, 'package.json'), 'utf8'));
    const hasEditorconfig = await lstat(path.join(ROOT, '.editorconfig')).then(() => true, () => false);
    problems.push(...findOrgConsistencyProblems(await readDoc('README.md'), pkg, hasEditorconfig));
  }

  // Non-current dataset IDs in anchored files must be allowlisted historical.
  for (const file of ANCHORED_FILES) {
    const text = await readDoc(file);
    const allowed = HISTORICAL_DATASET_IDS[file] ?? new Set();
    for (const match of text.matchAll(/naab-\d{4}\.\d{2}\.\d{2}/g)) {
      if (match[0] !== values.id && !allowed.has(match[0])) {
        problems.push(`${file}: dataset id ${match[0]} is neither current (${values.id}) nor allowlisted historical`);
      }
    }
  }

  // Upload lists must name the full asset set.
  for (const file of UPLOAD_LIST_FILES) {
    const text = await readDoc(file);
    for (const required of UPLOAD_REQUIRED) {
      if (!text.includes(required)) problems.push(`${file}: upload list is missing "${required}"`);
    }
  }

  // Every route must be mentioned where routes are documented.
  for (const file of ['AGENTS.md', 'docs/HANDOVER.md']) {
    const text = await readDoc(file);
    for (const route of ['/lab', '/meta', '/blitz']) {
      const routePattern = new RegExp(`(?<![A-Za-z0-9_-])${route}(?![A-Za-z0-9_-])`);
      if (!routePattern.test(text)) problems.push(`${file}: does not mention route ${route}`);
    }
  }

  // No stale "no sitemap" claim (a sitemap is emitted for VITE_SITE_URL builds).
  for (const file of [...ANCHORED_FILES, 'docs/deployment-shared-hosting.md']) {
    const text = await readDoc(file);
    if (/there is no sitemap|no sitemap in this build/i.test(text)) {
      problems.push(`${file}: stale "no sitemap" claim (VITE_SITE_URL builds emit sitemap.xml)`);
    }
  }

  // No exact test-count / bundle-size figures in current-facing prose.
  // The testing report's dated historical sections (§2+) are exempt; §1 is not.
  const testingReport = await readDoc('docs/testing-report.md');
  const currentSection = testingReport.split(/^## 2\./m)[0];
  for (const [file, text] of [
    ['README.md', await readDoc('README.md')],
    ['docs/HANDOVER.md', await readDoc('docs/HANDOVER.md')],
    ['docs/testing-report.md (§1)', currentSection],
  ]) {
    for (const figure of findStaleFigures(text)) {
      problems.push(`${file}: ${figure} must not be pinned in prose (it goes stale; run the command instead)`);
    }
  }

  // HANDOVER pins the oxlint major.minor; it must track package.json.
  {
    const pkg = JSON.parse(await readFile(path.join(ROOT, 'package.json'), 'utf8'));
    const declared = String(pkg.devDependencies?.oxlint ?? '').replace(/^[\^~]/, '');
    const declaredMinor = declared.split('.').slice(0, 2).join('.');
    const handover = await readDoc('docs/HANDOVER.md');
    const pinned = /oxlint (\d+\.\d+)/.exec(handover)?.[1];
    if (!pinned || pinned !== declaredMinor) {
      problems.push(
        `docs/HANDOVER.md: oxlint version pin "${pinned ?? 'missing'}" does not match package.json "${declared}"`,
      );
    }
  }

  if (write) {
    // Never rewrite prose from a dataset that disagrees with its own table:
    // abort before writing anything when the recomputed values mismatch.
    const datasetProblems = problems.filter((problem) => problem.startsWith('dataset.json '));
    if (datasetProblems.length > 0) {
      console.error('check-docs: refusing --write while dataset.json disagrees with recomputed values:');
      for (const problem of datasetProblems) console.error(`  - ${problem}`);
      process.exitCode = 1;
      return;
    }
    for (const file of dirty) {
      const target = path.join(ROOT, file);
      if ((await lstat(target).catch(() => null))?.isSymbolicLink()) {
        throw new Error(`Refusing to write through symlinked doc file: ${file}`);
      }
      await writeFile(target, fileCache.get(file), 'utf8');
    }
    if (dirty.size > 0) console.log(`check-docs: rewrote anchored values in ${[...dirty].join(', ')}`);
  }

  if (problems.length > 0) {
    console.error(`check-docs: ${problems.length} problem(s):`);
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exitCode = 1;
    return;
  }
  console.log(
    `check-docs: OK — docs agree with ${values.id} (${values.directions} directions, median ${values.median}, ${values.ge300} directions >=300 games)`,
  );
}

const isEntrypoint = (() => {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
  }
})();

if (isEntrypoint) {
  await runCli();
}
