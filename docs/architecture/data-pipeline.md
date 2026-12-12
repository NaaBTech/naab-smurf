# Data pipeline

The app consumes only generated JSON and self-hosted images. There is no runtime API call, no API key and no server process.

## 1. Pipeline overview

```text
scripts/fetch-data.mjs
  OpenDota constants ─┐
  OpenDota heroStats ─┤→ data/cache/*.json
  OpenDota matchups  ─┤   public/heroes/*.png
  Steam CDN images   ─┘   public/heroes/icons/*.png
                              │
scripts/build-dataset.mjs     ▼
  src/data/generated/heroes.json
  src/data/generated/matchups.json
  src/data/generated/meta.json
  src/data/generated/dataset.json
                              │
                              ▼
                    Vite static build (dist/)
```

## 2. Fetch stage

Command:

```bash
npm run data:fetch
```

Environment:

- `DOTA_PATCH` — **statistical** patch label stamped into the raw manifest (default `7.42`).
- `DOTA_GAME_PATCH` — current game version whose rules/mechanics were reviewed (default `7.42a`).
- `DOTA_PATCH_VERIFIED_AT` — curated-mechanics review date stamped by the build (default `2026-12-10`).
- `FETCH_CONCURRENCY` — image download concurrency (default `6`; must be an integer in 1..32 or the fetch fails).
- `REFRESH_CACHE=1` (or `--refresh`) — ignore the JSON/image cache and refetch everything (used by the daily workflow).

Behaviour:

1. Creates `data/cache/`, `public/heroes/`, `public/heroes/icons/`.
2. Fetches and caches:
   - `/api/constants/heroes`
   - `/api/constants/hero_abilities`
   - `/api/constants/abilities`
   - `/api/heroStats`
   - `/api/heroes/{id}/matchups` for all heroes (1.1 s delay between uncached calls; retries with quadratic backoff on 429/5xx).
3. Downloads each portrait and icon from Valve's Steam CDN if the file is absent.
4. Writes `data/cache/raw.json` with heroes, stats, matchups, ability names, ability kits and source metadata.

The stage is **resumable**: every JSON response and image is cached. Re-running after an interruption skips existing files. A full cold fetch takes several minutes because of the rate-limit delay.

No private token is used. The free OpenDota tier was sufficient at the review date (60 calls/minute, 3,000/day without a key). If a key is used, keep it in the shell/CI secret store, never in the repository or frontend.

## 3. Build stage

Command:

```bash
npm run data:build
```

Reads `data/cache/raw.json` and writes the generated files (`heroes.json`, `matchups.json`, `meta.json`, `dataset.json`, and `abilities.json` when ability images were fetched). Invalid cache content (duplicate/unknown ids, non-integer or inconsistent counts) fails the build before anything is written.

### `heroes.json`

One row per hero:

```ts
{ id, slug, name, attr, attack, roles[], cmEnabled, portrait, icon, aliases[], abilities[] }
```

- Sorted by localized name.
- `portrait` is `heroes/<file>.png`; `icon` is `heroes/icons/<file>.png`.
- Aliases are the provider aliases plus a humanised slug.
- Ability display names are filtered to remove generic/hidden/empty entries (no count cap — Invoker ships 14).

### `matchups.json`

```ts
{ "<heroId>": Array<[opponentId, games, wins]> }
```

- Directional: each row is from the keyed hero's perspective.
- Both directions are preserved; the pipeline does not reconcile them into an average the provider did not measure.
- Rows with zero games or self-matchups are dropped at fetch time.
- Current shipped snapshot (`naab-2026.12.10`): 15,958 directions, 891,250 game entries, 6,342 directions with ≥50 games. (An earlier 2026-11-23 snapshot had 15,962 / 941,350 / 6,714.)

### `meta.json`

Public and professional pick/win counts per hero. `pubRate` is `null` below 200 public picks; `proRate` is `null` below 20 pro picks. Professional fields are never merged into public matchup rates.

### `dataset.json`

Version and quality manifest:

```json
{
  "id": "naab-2026.11.23",
  "datasetVersion": "naab-2026.11.23",
  "patch": "7.42",
  "patchReleased": "2026-11-18",
  "gamePatch": "7.42a",
  "gamePatchReleased": "2026-11-24",
  "generatedAt": "2026-11-23T08:50:45.557Z",
  "sourceRetrievedAt": "2026-11-23T08:37:14.677Z",
  "lastUpdated": "2026-11-23T08:50:45.557Z",
  "patchVerifiedAt": "2026-11-25",
  "patchNotesUrl": "https://www.dota2.com/patches/7.42a",
  "patchAlignment": "Rolling, not patch-filtered; no 7.42a-only cohort claimed.",
  "metaCaveat": "Rolling public hero aggregate, not a 7.42a cohort.",
  "evidenceClasses": [
    { "id": "statistical", "label": "Statistical evidence" },
    { "id": "curated", "label": "Curated synergy" },
    { "id": "mechanical", "label": "Mechanically inferred" }
  ],
  "provider": "OpenDota",
  "rankScope": "all-ranks",
  "population": "Parsed public matches reported by OpenDota...",
  "matchupWindow": "Recent parsed public matches. OpenDota does not publish...",
  "heroCount": 127,
  "cmHeroCount": 127,
  "matchupDirections": 15962,
  "totalMatchupGames": 941350,
  "pairsWith50Games": 6714,
  "limitations": [...],
  "attribution": "..."
}
```

The UI reads this manifest directly; the data dialog, footer and analysis warnings use it. **The manifest is the contract.**

### Frontend consumption and route split

The home route imports only `src/data/dataset.ts`, a metadata-only module. The draft engine and the full matchup table live behind the lazy `LabPage` chunk. `src/data/heroes.ts` holds the roster needed by the engine; `src/data/index.ts` re-exports the full generated data for the lab. This keeps the first route from parsing 128 × 128 matchup rows and 128 editorial profiles just to render the marketing page. The lab CSS is imported by `LabPage.tsx` and emitted as a separate hashed stylesheet, so it is not a render-blocking download on the homepage.

## 4. Patch and refresh procedure

1. Confirm the live patch and its release date from Valve/Liquipedia. Do not guess.
2. Update `PATCH_RELEASED` in `scripts/build-dataset.mjs`; it is intentionally explicit rather than derived.
3. Run:

   ```bash
   DOTA_PATCH=7.43 npm run data:fetch
   DOTA_PATCH=7.43 npm run data:build
   ```

   On Windows Git Bash, the inline environment syntax works; in PowerShell use `$env:DOTA_PATCH="7.43"` first.
4. Review the generated counts. A sudden change in hero count, CM pool, image count or matchup directions is a signal, not an automatic pass.
5. Review `src/data/mechanics.ts` and `src/data/heroProfiles.ts` for abilities/mechanics changed by the patch. These are editorial and are **not** regenerated by the script.
6. Run tests, typecheck and a production build. Inspect the library in the browser.
7. Deploy the new `dist/` and the updated `public/heroes/` output.

The dataset ID is date-based (`naab-YYYY.MM.DD`). Multiple builds on the same day share an ID unless the script is changed; this is acceptable for a snapshot but not for reproducibility across deployments. A commit hash or incremental suffix would be a sensible future improvement.

Patch alignment is a manual, explicit step. The statistics were pulled on 2026-11-23 for **7.42** (released 2026-11-18). The game version moved to **7.42a** on 2026-11-24 (23:39 UTC), one day **after** the snapshot, so the shipped sample predates 7.42a entirely; rules and curated mechanics were reviewed against its notes on 2026-11-25. The manifest records both patches, the retrieval date and the review date, and the provider's rolling window is described rather than guessed. A statistics refresh does not become 7.42a-isolated data: OpenDota's aggregates remain multi-patch.

## 5. Validation and failure modes

The pipeline currently validates by construction and review rather than a formal JSON Schema step. Recommended checks before publishing:

- `heroCount === 128` and `cmHeroCount` matches the expected pool (`127`).
- Every hero has a portrait and icon file; no missing `<img>`.
- Every matchup opponent ID exists in `heroes.json`.
- No negative or zero games; no self-pair.
- `pairsWith50Games <= matchupDirections`.
- `totalMatchupGames` is plausible against the previous snapshot.
- No duplicate directions for the same hero/opponent.
- `pubRate`/`proRate` null rules hold.

Known failure modes:

- **Rate limiting / 429:** retry with backoff; the cache prevents refetching completed heroes.
- **Partial image download:** the fetch script fails (non-zero exit) before writing the manifest, so an incomplete asset set can never be published as a successful run; re-run to fill missing files. Check `public/heroes` count before deploying.
- **Provider schema drift:** the fetch script reads `games_played`, `wins`, and `hero_id` per matchup row and validates integers (`0 <= wins <= games`, unique opponents) before caching; the build re-validates the cached shape. A schema change fails loudly rather than coercing to zero; review the raw cache.
- **Stale cache:** `data:fetch` deliberately reuses cache. Delete `data/cache/matchups_*.json` (or the whole cache) to force a fresh pull. Do not delete `raw.json` unless you intend a full refetch.
- **Patch label mismatch:** `DOTA_PATCH` must be set for both fetch and build; otherwise the raw manifest and generated manifest can disagree. The build uses its own default if not set.
- **Hero kit changes:** generated ability display names update, but curated mechanical notes do not. This is the largest manual maintenance task after a major patch.

## 6. Attribution and storage

- Match statistics: OpenDota; link and attribution are in the UI.
- Hero imagery: Valve; used for identification, not as official branding.
- `data/cache` can be large (all raw matchup tables and images). It is build input, not a public asset. Do not upload it to the web root.
- `src/data/generated` is committed with the app so the build is reproducible without network access.
- `public/heroes` is public and self-hosted; no hotlinking to Steam CDN at runtime.

## 7. Scheduled refresh (implemented)

`.github/workflows/data-update.yml` runs daily (`15 5 * * *`, plus manual dispatch with a force-refresh input):

1. `scripts/check-data-update.mjs` compares the shipped dataset against live OpenDota constants/heroStats (patch change, roster/CM-pool diffs, ability-kit diffs, sample-volume growth, dataset age) and emits `needs_update` / `breaking_review_needed` outputs.
2. When an update is needed, `npm run data:update` refreshes the cache and rebuilds the generated dataset.
3. The workflow then runs lint, tests, both production builds, the browser sweep and `npm audit --audit-level=high` locally. Breaking changes (new patch/roster/CM change) or any verify failure open a manual-review issue instead of a PR.
4. A passing, non-breaking refresh is committed to the `automated/data-update` branch as a PR. With a PAT (`AUTO_MERGE_TOKEN`) the PR is handed to native auto-merge so required checks gate it; with `GITHUB_TOKEN` alone (which triggers no PR workflows) it merges directly only after every local verify gate passed, and a failed merge fails the run loudly.

Do not make the production site depend on the workflow. A failed refresh should leave the last known-good static build serving, with its actual patch label; the scripts remain the source of truth and the workflow only drives them.
