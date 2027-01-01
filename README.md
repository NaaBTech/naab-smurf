<!-- markdownlint-disable-next-line MD041 -->
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/logo-dark.svg">
    <img src="assets/brand/logo-light.svg" alt="NaaB Smurf" width="520">
  </picture>
</p>

[![CI](https://github.com/NaaBTech/naab-smurf/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/NaaBTech/naab-smurf/actions/workflows/ci.yml)
[![Security](https://github.com/NaaBTech/naab-smurf/actions/workflows/security.yml/badge.svg?branch=main)](https://github.com/NaaBTech/naab-smurf/actions/workflows/security.yml)
[![Documentation lint](https://github.com/NaaBTech/naab-smurf/actions/workflows/docs-lint.yml/badge.svg?branch=main)](https://github.com/NaaBTech/naab-smurf/actions/workflows/docs-lint.yml)
[![Version](https://img.shields.io/badge/version-1.0.0-informational.svg)](package.json)
[![License: AGPL-3.0](https://img.shields.io/badge/License-AGPL_3.0-blue.svg)](LICENSE)

**Read the draft. Make the pick.**

NaaB Smurf is a static, client-side Dota 2 draft workbench. It combines a full 24-action Captains Mode simulator, a flexible 5v5 Quick Draft analyser and a phase-aware Ranked All Pick assistant with an explainable recommendation engine. Every recommendation exposes its matchup sample, mechanical note, synergy link, role fit, lane model or composition gap instead of hiding behind one opaque win rate.

The product is deliberately focused: no accounts, no backend, no database, no blog, no tracking. The production build is a folder of static files that can live in a WordPress subdirectory.

> **Status: Beta (side project) — v1.0.0 in this tree. Production domain chosen: `naabsmurf.ir` (2027-01-01), but it is not yet registered and the site is not live; registration and deployment are pending.** NaaB Smurf sits outside NaaB Tech's core offering and receives minimal maintenance only.
> **Start here:** [Quick start](#quick-start) (local dev server; there is no public demo URL yet).

*NaaB Smurf is an independent fan project. It is not affiliated with or endorsed by Valve Corporation. Dota 2 and the Dota 2 logo are trademarks of Valve; the logo is used for identification only. Hero names and imagery belong to Valve and are used for identification. Match statistics are attributed to OpenDota.*

---

## What is in the product

- **Captains Mode simulator** — the 24-action **7.40+** order (the pick structure is unchanged from 7.34; the third ban phase alternates), first-pick side selection, Radiant/Dire mapping, legal-action enforcement, undo/redo, reset, history and complete 5v5 analysis.
- **Quick Draft** — build both five-hero lineups, assign or change flexible positions, replace/remove/swap sides, and analyse incomplete drafts.
- **Ranked All Pick assistant** — records only information a player can see: revealed picks for **either team** in the 2 / 2 / 1 structure, the player's own side and role, and optional known system bans. Recording the enemy's revealed picks is what makes a real 5v5 enemy lineup available to the analysis. It never guesses hidden selections.
- **Hero picker** — 128 heroes (127 Captains Mode enabled), aliases, attribute, attack type, position, role and Captains Mode filters, search shortcut, used/banned states.
- **Counter analysis** — separate statistical matchup evidence and curated mechanical answers, with game counts, Wilson intervals, shrinkage and confidence.
- **Synergy and combos** — curated pair/triple combinations and modelled trait interactions, explicitly labelled as modelled because OpenDota has no allied-pair win rates.
- **Anti-synergy** — greedy timing overlap, single-target concentration, missing disable/save/frontline/initiation/wave clear, duplicate positions and curated friction pairs, each with compensation advice.
- **Composition analysis** — explained dimensions (initiation, reliable disable, save, teamfight, burst, sustained damage, wave clear, tower, Roshan, catch, frontline, sustain, scaling, lane, mobility, objective control, damage balance), plus identities and needs.
- **Recommendations and bans** — contextual best picks, weakest picks and ban threats, each with a reason chain and confidence.
- **Share and persistence** — compact base64url draft links and local browser restore. No personal data.
- **Dota 2 hero** — the recognizable Dota 2 emblem built from ~1,000 embers on a Canvas 2D layer: tapered streaks and glowing fragments sampled from the SVG path, a flow field with a rising draft, pointer turbulence with a reticle, a click shockwave that disperses and reforms the shell, depth parallax, device-tiered density and a single static frame under reduced motion. The NaaB Smurf wordmark sits below it.
- **Quick Draft first** — opening `/lab`, or pressing any "Draft Lab" call to action, lands on **Quick Draft** with a place to start immediately. Only a share link that explicitly encodes Captains Mode or Ranked All Pick restores that mode; a draft saved in another mode is offered in a banner instead of hijacking the entry.
- **Clean URLs** — `/`, `/lab`, `/meta` and `/blitz` on the history API (no hash), `/draft/`, `/draft/lab`, `/draft/meta` and `/draft/blitz` in production, refresh-safe through a scoped `.htaccess`. Legacy `#/lab` links redirect to the clean route with their `?d=` payload intact.
- **Footer and identity** — one config file (`src/config/site.ts`) owns brand copy, the five social destinations, the NaaB Tech attribution and navigation. Unset destinations render as disabled "Soon" controls rather than fake links, and the copyright year is computed.

---

## The hero visual

The hero is built around the recognizable **Dota 2 emblem** — the ragged red tile with the three lane cutouts — but there is no solid logo in the scene. The 24 × 24 SVG path in `src/components/dotaLogo.ts` is sampled into ember targets: fill points use `isPointInFill`, boundary points use `getPointAtLength`. The embers are then drawn on a **Canvas 2D** layer rather than as DOM or SVG nodes, so a thousand independently moving particles cost one composited surface instead of a thousand elements. The physics live in `src/components/emberField.ts` (headless, unit-tested); `src/components/HeroScene.tsx` owns the canvas, the SVG frame and the single requestAnimationFrame loop. The NaaB Smurf N crest remains the site brand mark in the header, footer and favicon; it is not part of the Dota 2 logo.

**The ember look.** Every particle is an ember, not a ball: a short tapered streak drawn along its own velocity, with a hot amber core, a crimson-orange body and a soft bloom that only the brightest few percent receive. Length, brightness and phase vary per ember, and the palette is weighted to deep crimson and red with restrained amber highlights, so the field reads as molten metal and embers rather than a campfire. The three lane cutouts stay open, which keeps the silhouette unmistakable.

**Artwork limitation:** the vector path is a CC0-1.0 tracing of the official Dota 2 emblem from [Simple Icons](https://github.com/simple-icons/simple-icons). Dota 2 and the Dota 2 logo are trademarks of Valve Corporation. This repository does not contain a Valve-issued license or any claim of endorsement; the mark is used for identification in an unofficial, non-commercial fan project. If formally licensed artwork is required, replace only the path in `src/components/dotaLogo.ts` with the licensed file; the sampler will rebuild the particle emblem from it.

The particle emblem is one composition, not a logo pasted over unrelated decoration:

- **Desktop:** 1,000 emblem embers (320 sampled on the outline, 680 inside the fill) plus 90 free-floating dust embers.
- **Tablet:** 780 emblem embers plus 48 dust, with pointer interaction retained at lower complexity.
- **Mobile:** 600 / 500 / 420 embers by capability tier, no pointer dependency (touch reads as ambient), and a proportionally larger emblem.
- **Reduced motion:** one static frame of 1,000 embers, drawn once. No rAF loop, no pointer effects, no burst; the hero copy and buttons are untouched.
- **Idle:** a low-frequency flow field plus a slow rising draft. Embers drift, brighten and dim on their own phases while a damped spring holds each one to its sampled home, so movement is real velocity rather than noise.
- **Pointer:** nearby embers are pushed tangentially around the cursor, a wake trails a moving pointer and a reticle ring follows it; moving away lets the field settle back into the emblem.
- **Click:** one radial shell burst throws the affected embers outward with a shockwave ring, then the shell reforms within about a second. Bursts have a cooldown and never fire on their own.
- **Cheap by construction:** no canvas `shadowBlur`, no per-particle SVG filter, a DPR cap, tight bloom and a runtime FPS watchdog that sheds dust and bloom on weak devices. Animation mutates the canvas and a few CSS variables inside `requestAnimationFrame`; React never re-renders per particle.

---

## Quick start

Requirements: Node.js `^22.22.2 || ^24.15.0 || >=26.0.0` (enforced by `engines` in `package.json`) and npm.

```bash
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```

Open `http://127.0.0.1:5173/` for the homepage and `http://127.0.0.1:5173/lab` for the Draft Lab.

```bash
npm test            # domain + UI tests (Vitest)
npm run typecheck   # TypeScript only
npm run lint        # oxlint static analysis
npm run build       # typecheck + production static build into dist/ (assets at /assets/)
npm run build:draft # same build under a /draft/ base path for shared hosting
npm run preview       # serve a root-base build locally
npm run preview:draft # serve the /draft/ build (use after build:draft)
```

Lint is available through `npm run lint` (oxlint); typecheck and the test suite remain the other static checks. Run them rather than trusting counts quoted in prose — this README deliberately does not pin exact test counts or bundle sizes, which go stale on the next commit (`npm run check:docs` guards that).

Data tools:

```bash
npm run data:check  # lightweight OpenDota change check (no full pull)
npm run data:fetch  # fetch OpenDota material + images (reuses cache; force with: npm run data:fetch -- --refresh)
npm run data:build  # rebuild src/data/generated from the cache
npm run data:update # fetch with --refresh, then build (the normal refresh path)
npm run check:docs  # verify anchored doc values against the dataset (--write refreshes them)
```

`data:fetch` reuses `data/cache/` when present and refuses to reuse material fetched under a different `DOTA_PATCH` label — pass `-- --refresh` (as `data:update` does internally; npm swallows a bare `--refresh`) after a patch change instead of relabelling old statistics. The fetch stage writes `data/cache/` (including its `manifest.json`), `public/heroes/` (+ `icons/`) and `public/abilities/`; the build stage writes only the five JSON files in `src/data/generated/`. See [docs/architecture/data-pipeline.md](docs/architecture/data-pipeline.md).

---

## Project map

```text
src/
  domain/
    rules.ts          Captains Mode sequence, RAP rounds, timers, positions
    draft.ts          Draft state, command validation, history, share core
    analysis.ts       Matchups, confidence, composition, lanes, recommendations
    share.ts          Compact URL encoding/decoding and validation
    meta.ts           Meta Snapshot ranking
    blitz.ts          Draft Blitz drill engine
    types.ts          Shared domain types
  data/
    mechanics.ts      Curated mechanics, synergy, friction and combos
    heroProfiles.ts   Editorial capability profiles for all heroes
    dataset.ts        Lightweight metadata used by the home route
    heroes.ts         Hero-only roster used by the draft engine
    abilities.ts      Ability-name -> icon lookup
    meta.ts           Hero meta lookup
    index.ts          Typed access to the generated dataset
    generated/        heroes.json, matchups.json, meta.json, dataset.json, abilities.json
  components/         React views (LabShell/LabPage, MetaPage, BlitzPage, DataNotes,
                      DraftBoard, HeroPicker, AnalysisPanel, ...); emberField.ts
                      (headless ember physics), HeroScene.tsx (canvas renderer)
  config/site.ts      Brand copy, socials, NaaB Tech attribution, nav
  lib/                router.ts (base-aware history router, legacy hash migration),
                      format.ts, keyboard.ts, draftDrag.ts
  styles/             Tokens, base, home, lab and pages CSS
  test/               jsdom shims
scripts/
  fetch-data.mjs        Resumable OpenDota + Steam CDN fetch
  build-dataset.mjs     Validated compact dataset generation
  check-data-update.mjs Daily OpenDota change check (+ its test)
  check-docs.mjs        Docs/dataset consistency guard
  qa-browser.mjs        Browser sweep (npm run test:browser)
  php-router.php        Local Apache-contract emulator for the draft dist
docs/                   Research, data, architecture, deployment, design
public/heroes/          128 portraits + 128 icons, self-hosted
public/abilities/       Referenced ability icons, self-hosted
public/                 .htaccess, favicon.svg/.ico, icon-192/512.png, og-cover.png,
                        robots.txt, site.webmanifest
```

React components never decide a draft rule. Illegal actions are rejected in `domain/draft.ts`; the UI only renders the result and toasts the error.

---

## Verified data snapshot

| Field | Value |
|---|---|
| Dataset | `naab-2026.12.17` (statistics) |
| Statistical patch | `7.42` (released 2026-11-18) |
| Game version | `7.42a` (released 2026-11-24 23:39 UTC; Bex added 2026-12-09; reviewed 2026-12-10) |
| Provider | OpenDota public API |
| Source retrieved | 2026-12-17T11:46:58.442Z |
| Heroes / CM pool | 128 / 127 |
| Directional matchup rows | 15,982 |
| Matchup games represented | 869,150 |
| Pairs with >= 50 games | 6,214 |
| Median games per direction | 37 |
| Directions with >= 300 games | 90 |
| Rank scope | All ranks only |

### Patch 7.42a compatibility

Patch **7.42a** shipped on **2026-11-24** (23:39 UTC). Its complete official notes were reviewed on **2026-11-25** and re-verified on **2026-12-10** with the shipped dataset refresh (`patchVerifiedAt`). Captains Mode is unchanged. Every hero, ability, item and neutral-creep change was checked against the curated layer: the only new draft-relevant interaction is Timbersaw's **Reactive Armor**, which now gains a stack when an attack misses him (evasion, blind or uphill), so Phantom Assassin's Blur no longer denies his durability. That interaction was added. No existing curated counter or synergy was invalidated by 7.42a, so none was removed.

The statistics are a separate snapshot: retrieved on **2026-12-17**, after 7.42a shipped on 2026-11-24. OpenDota's matchup and hero-stat aggregates are **rolling and not patch-filtered**, so the sample mixes matches across **7.42 and 7.42a** and is isolated to neither cohort. The UI shows the game version (`7.42a`) beside `stats 7.42 rolling`, says "rolling public win rate — not patch-isolated", and does not claim a 7.42a-only cohort. The dataset ID, statistical patch and last-update date are shown in the data dialog.

**Why there is no patch selector.** The lab used to expose a `<select>` whose second option was `Pre-7.42a - warn`. It had no data behind it: no historical matchup table, no per-patch mechanics, no patch-isolated statistics. All it did was downgrade every recommendation's confidence and add a warning, while sitting next to dataset metadata and looking like a data filter. It was removed. The lab now shows the three facts it actually has, permanently, in the status bar and in the data dialog: **Game mechanics: 7.42a verified**, **Statistics: 7.42 rolling — not patch-isolated**, and the dataset id with its last-update date. `AnalysisContext.patch` still exists internally (always the supported game version) so old share payloads keep decoding; an old payload cannot request unsupported mechanics, and the confidence note about rolling statistics is always visible rather than opt-in.

A data audit during this pass found and fixed real defects: Clockwerk's matchup rows referred to a non-existent `clockwerk` slug (the correct slug is `rattletrap`), Anti-Mage's target used `anti-mage` instead of `antimage`, Techies still referenced the removed Remote Mines instead of M.A.D., and several generic synergy labels were replaced with actual ability names (Sun Strike, Juxtapose, Bramble Maze, Finger of Death). A test now guards hero slugs and curated ability names.

### Three kinds of evidence

The product never blends these silently:

1. **Statistical evidence** — observed directional matchup outcomes, with game counts, Wilson intervals and confidence bands. Sample-size shrinkage applies.
2. **Curated synergy** — editorially reviewed hero combinations. It is not a win rate and is never labelled as one. OpenDota does not expose allied-pair outcomes.
3. **Mechanically inferred** — qualitative ability interactions reviewed against the 7.42a patch notes. These are not mined probabilities, and numeric values are not modelled.

No rank-bracket split, allied-pair win rate, exact provider matchup window or patch-specific split is shipped. The UI says so. See [docs/research/data-source-evaluation.md](docs/research/data-source-evaluation.md).

---

## Scoring in one paragraph

Recommendations start at 50 and add bounded components: statistical matchup edges (shrunk and confidence weighted), curated/modelled synergy, role fit, composition gaps, lane outlook, a small patch-meta term, minus new anti-synergy findings, bracket uncertainty and patch mismatch. The result is clamped to 1–99 and labelled **Draft Fit**. It is a comparative heuristic, not a calibrated probability. Draft Advantage compares composition, matchups and synergy and is also explicitly not a win probability. Full formulas and limitations: [docs/research/scoring-methodology.md](docs/research/scoring-methodology.md).

---

## Performance

The lab, meta snapshot, blitz trainer and data-notes dialog are split out of the first route instead of shipping one large bundle to visitors who only read the homepage. A production build (`npm run build`; hashes and exact sizes vary per build, so none are pinned here) emits roughly:

| Chunk | Role |
|---|---|
| `index-*.js` / `index-*.css` | Home shell |
| `vendor-react-*.js` | React runtime |
| `LabShell-*.js` / `LabShell-*.css` | Lazy Draft Lab |
| `MetaPage-*.js`, `BlitzPage-*.js`, `DataNotes-*.js` | Lazy routes/dialog |
| `analysis-*.js` | Lazy analysis engine (with the lab) |
| `data-matchups-*.js` | Lazy directional matchup table (the largest data chunk) |
| `data-roster-*.js`, `data-abilities-*.js` | Lazy/shared roster, meta, profiles, ability icons |

`LabShell`, `MetaPage`, `BlitzPage` and `DataNotes` load with `React.lazy` + `Suspense`, their stylesheets travel with their chunks, and the home route reads a lightweight dataset metadata module (`src/data/dataset.ts`) rather than the full matchup/hero/profile data — keep it that way: importing the `src/data` barrel from a home component collapses the split. The lab chunks remain large because they carry the full directional matchup table and the analysis engine; both are required for offline, static analysis. No functionality was removed to hit a size target. Upload the whole `assets/` folder on deploy; never cherry-pick files by name.

Hero images are self-hosted, lazy-loaded and sized (portraits typically 256×144, icons typically 32×32; a few upstream files differ slightly). The picker renders 128 cards; off-screen images use `loading="lazy"`.

**Load budget** (cold cache): the homepage loads the index + vendor-react JS, the index CSS and the two self-hosted fonts, and paints its first content before the lazy routes are ever requested; opening the lab adds the lazy lab/analysis/roster/matchup chunks. Portrait images are `loading="lazy" decoding="async"`, so only the visible grid rows load.

**Hero budget.** Measured on the production build in this machine's preview panel: the desktop field draws 1,090 embers in a 621² CSS-px canvas at DPR 1 with ~764 canvas calls and **≈2.9 ms of canvas API time per frame**. The panel throttles `requestAnimationFrame` (an empty page measured ~32 fps there), so its FPS number says more about the panel than about the field: the field measured ~41 fps against that ceiling. Treat the millisecond cost per frame and the call count as the real figures, and the frame rate as indicative only. A reduced-motion visitor gets a single drawn frame and no loop. No physical phone, Safari or Firefox was measured.

---

## Tests and validation

```bash
npm run lint
npm test
```

Lint, typecheck and the test suite must all pass (`npm test` prints the exact live count and exit code; types are checked by `npm run typecheck`). Exact counts are intentionally not quoted here — they change with every added regression test.

The suite covers the exact 24-action sequence, both first-pick mappings, complete drafts, illegal actions, duplicate prevention, quick replace/remove/position swap/side swap, all-pick phase caps, known bans, two-team revealed-pick recording, undo/redo/reset, sharing round-trips (including after side swaps, cross-side moves, edits and RAP bans) and malicious payload rejection, cross-dataset local restore, matchup confidence, missing samples, composition, anti-synergy, lane outlooks, recommendation ranking, worst picks, bans, patch/bracket warnings, the Meta Snapshot ranking and Blitz trainer pools/timer, hero search/filter, keyboard focus and shortcuts, mobile panel switching, the share dialog, toasts and error-boundary recovery, and dataset/ability integrity (unique ids, slugs and files; complete portrait/icon sets; valid matchup ids; mirrored directional totals; CM availability; no ambiguous alias collisions).

This pass added the regression tests the new behaviour needs: history routing (`/lab`, base-path building, legacy `#/lab` migration with the payload preserved, popstate), Quick Draft as the default entry and reset target, a saved Captains Mode draft not overriding the default, the footer's five socials and their disabled/configured states, the computed copyright line, and the ember field (counts, dispersion and reform, burst cooldown, pointer turbulence, settling, dust culling). The hero tests now assert the canvas field's device tiers, pointer reaction and burst/reform rather than SVG node counts.

The full execution record, production build, subdirectory checks and unverified areas are in [docs/testing-report.md](docs/testing-report.md). No claim is made that every route or device was exercised.

---

## Visual QA

Rendered from the **production build served under `/draft/`** in Chromium on this machine. These are actual screenshots, not mockups:

| View | Screenshot |
|---|---|
| Home, desktop 1280×800 | [naab-home-desktop-1280.png](screenshots/naab-home-desktop-1280.png) |
| Home, mobile 390×844 | [naab-home-mobile-390.png](screenshots/naab-home-mobile-390.png) |
| Footer and socials, 1280 | [naab-home-footer-1280.png](screenshots/naab-home-footer-1280.png) |
| Ember field, pointer interaction | [naab-hero-pointer-1280.png](screenshots/naab-hero-pointer-1280.png) |
| Ember field, click burst | [naab-hero-burst-1280.png](screenshots/naab-hero-burst-1280.png) |
| Draft Lab, Quick Draft default, 1280 | [naab-lab-desktop-1280.png](screenshots/naab-lab-desktop-1280.png) |
| Draft Lab, mobile 390×844 | [naab-lab-mobile-390.png](screenshots/naab-lab-mobile-390.png) |
| Composition analysis | [naab-lab-composition.png](screenshots/naab-lab-composition.png) |
| Counter evidence | [naab-lab-counters.png](screenshots/naab-lab-counters.png) |
| Synergy evidence | [naab-lab-synergy.png](screenshots/naab-lab-synergy.png) |
| Ban threats | [naab-lab-bans.png](screenshots/naab-lab-bans.png) |
| Data and method dialog | [naab-lab-data-dialog.png](screenshots/naab-lab-data-dialog.png) |

The analysis and dialog captures above predate the hero rework; they show pages the hero change does not touch, so they were kept rather than re-shot.

What was actually checked in this pass:

- **Eight viewports** (320×568, 360×800, 390×844, 768×1024, 1024×768, 1280×720, 1440×900, 1920×1080) × both routes, 16 page loads against the `/draft/` build: **zero horizontal overflow**, **zero clipped text**, **zero controls below the 24 px target minimum**, **zero console errors**, **zero failed requests**, and every asset requested under `/draft/`.
- The primary hero action stays above the fold at every size, including 320×568 (CTA at y 513 of 568).
- **Routes:** `/draft/` (homepage), `/draft/lab` (direct load, Quick Draft selected), `/draft/meta` and `/draft/blitz` (direct loads), a refresh on `/draft/lab`, the legacy `/draft/#/lab` (redirects to `/draft/lab` and renders the lab), and a share link round-trip (`/draft/lab?d=…` restores the saved draft and then the URL is cleaned to `/draft/lab`). The automated browser sweep (`npm run test:browser`) re-checks all four routes at three viewports on every run.
- **Footer at 1280:** five social links to the configured NaaB Tech destinations in `src/config/site.ts` (Telegram, Instagram, LinkedIn, X, GitHub; an unset URL would render as a disabled "Soon" control instead of a fake link), `© 2026 NaaB Smurf. All rights reserved.` computed from the current year, `Powered by NaaB Tech` linked to the configured parent URL, and the dataset disclosure line beneath the columns.
- **Ember field:** the pointer still shows the reticle and a cavity in the shell; the burst still shows the shockwave and the embers thrown outward. Screenshots are single frames, so reformation was verified by the automated tests and by the field's own state, not by a video.
- The desktop captures are bitmaps downscaled by the preview panel (759 px wide) although the page itself rendered at 1280 px; read them for composition and colour, not pixel-level detail.
- Reduced motion was verified through the automated tests and the component's rendered state (one drawn frame, no loop); it was not captured as a still this time.
- No physical phone, Safari/Firefox, screen-reader audit or real cPanel host was used.

---

## Production build and shared hosting

```bash
npm run build        # domain root: /assets/…, routes /, /lab, /meta, /blitz
npm run build:draft  # subdirectory: /draft/assets/…, routes /draft/, /draft/lab, /draft/meta, /draft/blitz
```

The base path is configurable: `vite.config.ts` reads `VITE_BASE` (default `/`) from the shell environment or a `.env` file via Vite's `loadEnv` (shell wins), and `build:draft` passes `--base=/draft/`. The router derives its base from `import.meta.env.BASE_URL`, so asset URLs and route matching cannot disagree, and a refresh on a nested route never resolves assets relative to `/draft/lab/`. Use the build that matches where the folder will live; a `/draft/` build uploaded to a domain root (or vice versa) will load neither its assets nor its routes correctly.

Routing is history-based (`/lab`), so a static host has to answer a deep link with the app shell. The build ships `public/.htaccess` (copied into `dist/`), scoped to the Draft Lab directory so the WordPress site above it is untouched. The snippet below is **abbreviated** — the shipped file also carries security headers, method refusal, cache rules and real `404`s for missing file-like requests; always upload it as-is, never recreate it from this snippet:

```apache
DirectoryIndex index.html
<IfModule mod_negotiation.c>
  Options -MultiViews
</IfModule>

<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteBase /draft/
  RewriteCond %{REQUEST_FILENAME} -f [OR]
  RewriteCond %{REQUEST_FILENAME} -d
  RewriteRule ^ - [L]
  RewriteRule ^index\.html$ - [L]
  RewriteRule . index.html [L]
</IfModule>
```

Real files (`/draft/assets/*.js`, `/draft/heroes/*.png`, fonts) are served directly by the first two conditions; extensionless client routes inside `/draft/` become the shell, while a missing file-like request (a stale hashed chunk, a missing image) returns a real `404` instead of the HTML shell. The same file stops `index.html` from being cached, so a deploy is picked up on the next load. If the host ignores `.htaccess` (`AllowOverride None`, nginx, some panels), `/draft/lab` will 404 on refresh: either enable the rewrite or point the directory's 404 handler at `index.html`.

The build emits several JS/CSS chunks (entry, vendor, and lazy per-route chunks — see the Performance table). Upload the whole `assets/` folder; never cherry-pick chunk files by name, because the lazy chunks reference each other. Do not upload `node_modules`, `data/cache`, source files or `.env` files. Upload new `assets/` first and overwrite `index.html` last when updating. Practical handover, verification, update/rollback and troubleshooting: [docs/deployment-shared-hosting.md](docs/deployment-shared-hosting.md); WordPress-specific detail: [docs/deployment/cpanel-deployment.md](docs/deployment/cpanel-deployment.md).

---

## Known limitations

- The shipped sample is **all ranks**. Selecting a bracket lowers confidence and says that no bracket-specific evidence is shipped; it does not invent a bracket split.
- OpenDota provides **no allied-pair win rates**. Synergy is curated or modelled from hero capabilities and is never labelled statistical.
- Mechanical counters are curated editorial content for game version 7.42a. They are not automatically extracted from current game files; verify interactions after a major patch. Statistical matchup data remains a rolling 7.42-era aggregate, not a 7.42a cohort.
- Matchup windows and sampling are provider-controlled and only partially documented. Game counts are shown per direction. The rolling aggregates are not patch-isolated.
- Ranked All Pick is an information assistant, not a matchmaking client. Hidden simultaneous picks and random system bans cannot be known.
- Draft Fit and Draft Advantage are heuristics. No trained, calibrated win-probability model is implemented or implied.
- Hero capability profiles are editorial. They intentionally favour explainability over a learned model and can be wrong for unusual builds.
- The UI is English-only. A future Persian/RTL release needs a translation pass and direction-specific layout review; this build does not implement a language switcher.
- **Clean URLs need a server fallback.** `/draft/lab` is resolved on the client. Without the shipped `.htaccess` (or an equivalent rewrite/404 fallback), a deep link or refresh returns the host's 404 even though in-app navigation still works.
- **Social links and the NaaB Tech URL live only in `src/config/site.ts`.** All five social destinations and the parent URL are currently configured and render as real links; if a URL is ever unset, that control renders as a disabled "Soon" state instead of a fake destination — a placeholder account is never invented.
- No analytics, accounts, server APIs or personal data are present.
- **Production domain chosen, not yet live.** `naabsmurf.ir` was chosen on 2027-01-01 but is not yet registered and nothing is deployed there. The tracked `.env.production` sets `VITE_SITE_URL=https://naabsmurf.ir`, so `npm run build` (domain root) emits absolute `og:image` / `twitter:image`, `og:url` and `link rel="canonical"` for `https://naabsmurf.ir/`, absolute JSON-LD `url`/`image`, a root-only `sitemap.xml` (only `https://naabsmurf.ir/` — `/lab`, `/meta` and `/blitz` are client routes of the same document whose canonical is the root) and the matching `Sitemap:` line in `robots.txt`. A subdirectory build (`npm run build:draft`) runs in `--mode draft` with the tracked `.env.draft` leaving `VITE_SITE_URL=` empty, so it does not inherit `.env.production` or point its canonical at `https://naabsmurf.ir/draft/`; with no origin the social tags stay base-absolute paths and no sitemap is emitted (override via shell `VITE_SITE_URL` if deploying under its own origin). The card itself (`public/og-cover.png`, 1200×630) is a capture of the current landing page.
- The Dota 2 mark is a Valve trademark. No Valve-issued license is bundled; re-check Valve's trademark and fan-content terms before monetisation.

---

## Documentation

- [Brand and hero design](docs/design/brand-and-hero.md)
- [Competitor analysis](docs/research/competitor-analysis.md)
- [Data source evaluation](docs/research/data-source-evaluation.md)
- [Scoring methodology](docs/research/scoring-methodology.md)
- [Draft engine architecture](docs/architecture/draft-engine.md)
- [Data pipeline](docs/architecture/data-pipeline.md)
- [Handover and project state](docs/HANDOVER.md)
- [Shared hosting deployment (DirectAdmin / cPanel)](docs/deployment-shared-hosting.md)
- [cPanel / WordPress subdirectory deployment](docs/deployment/cpanel-deployment.md)
- [Testing and validation report](docs/testing-report.md)

## Attribution and asset notes

Match statistics: [OpenDota](https://www.opendota.com/), an open-source Dota 2 data platform. Hero portraits and icons: Valve Corporation, downloaded from Valve's Steam CDN for hero identification. The central Dota 2 emblem is built from a CC0-1.0 vector tracing from [Simple Icons](https://github.com/simple-icons/simple-icons/blob/develop/icons/dota2.svg); Dota 2 and the Dota 2 logo are trademarks of Valve Corporation and are used for identification in this unofficial fan project. The NaaB Smurf crest is an original site brand mark. Fonts (Inter, Space Grotesk) are self-hosted under the SIL Open Font License. Before any commercial launch, review Valve's fan-content and trademark terms, OpenDota's current API terms and the font licences.

---

## License

This project's source code and tooling are licensed under the GNU Affero General Public License v3.0 (AGPL-3.0-only). See [LICENSE](LICENSE) for full terms. Third-party assets, game trademarks, fonts, and external data remain subject to their respective terms noted above.

Brand and logo files under `assets/brand/` are reserved NaaB Tech trademark assets (unmodified display only, per organization [`TRADEMARK.md`](https://github.com/NaaBTech/.github/blob/main/TRADEMARK.md)); they are not relicensed under AGPL-3.0.

---

## More from NaaB Tech

- [NaaB Tools](https://naabtools.ir) — browser-based everyday and developer tools.
- [NaaB Gate](https://github.com/NaaBTech/naab-gate) — lightweight web request firewall for Apache and Nginx.
- [NaaB SysCheck](https://github.com/NaaBTech/naab-syscheck) — single-file PHP server and hosting diagnostics.
- [NaaB Security Checklist](https://github.com/NaaBTech/naab-security-checklist) — verifiable security checklists with testable controls.

## Governance

Security policy for this project is documented in [SECURITY.md](SECURITY.md). Community health defaults (Code of Conduct, Contributing Guidelines, and Support) are inherited from [NaaBTech/.github](https://github.com/NaaBTech/.github):

- [Code of Conduct](https://github.com/NaaBTech/.github/blob/main/CODE_OF_CONDUCT.md)
- [Contributing Guidelines](https://github.com/NaaBTech/.github/blob/main/CONTRIBUTING.md)
- [Support](https://github.com/NaaBTech/.github/blob/main/SUPPORT.md)

Part of [NaaB Tech](https://github.com/NaaBTech).
