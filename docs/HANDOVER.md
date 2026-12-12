# Handover — NaaB Smurf Draft Lab

Last verified: **2026-12-10**. This document describes the repository as it actually is, not an earlier plan. Everything below was checked against the current source, the generated dataset and a fresh production build.

---

## 1. What the project is

**NaaB Smurf — Dota 2 Draft Lab** (`Read the draft. Make the pick.`) is a static, client-side Dota 2 draft workbench. It has three modes:

1. **Captains Mode** — a rules-enforced 24-action simulator (7 bans + 5 picks per side) with first-pick side selection, undo/redo, reset and a complete 5v5 analysis.
2. **Quick Draft** — build both five-hero lineups with flexible, swappable positions and analyse incomplete drafts.
3. **Ranked All Pick** — record only revealed information (2 / 2 / 1 rounds, both teams), set your own side and role, optionally record up to 16 known system bans.

Every recommendation exposes its evidence: statistical matchup (games, Wilson interval, shrinkage, confidence), curated synergy, mechanically inferred interaction, role/lane fit and composition gaps. Draft Fit and Draft Advantage are **heuristics**, never win probabilities.

**Architecture in one sentence:** a Vite + React single-page app with a small hand-written history router (`src/lib/router.ts`, no router dependency), no backend, no database and no runtime API calls; all statistics, hero art and fonts are bundled at build time into a static `dist/` folder built either for a domain root (`/`, `/lab`) or a `/draft/` subdirectory (`/draft/`, `/draft/lab`).

Data flow:

```text
OpenDota public API  →  scripts/fetch-data.mjs  →  data/cache/raw.json
                     →  scripts/build-dataset.mjs →  src/data/generated/*.json
                     →  bundled into the JS chunks at build time
```

At runtime the app reads only bundled JSON. `localStorage` stores the current draft; the URL carries shared drafts.

---

## 2. Technologies and dependencies

| Layer | Choice |
|---|---|
| UI | React 19 + React DOM 19, function components and hooks, no state library |
| Build | Vite 8, `@vitejs/plugin-react` 6, TypeScript 7 (`tsc --noEmit`) |
| Tests | Vitest 5 + Testing Library + jsdom |
| Lint | oxlint 1.96 (`npm run lint`, `oxlint src scripts`) |
| Styling | Hand-written CSS with custom properties (`src/styles/`), no CSS framework |
| Animation | Hand-written Canvas 2D ember field (`src/components/emberField.ts` + `HeroScene.tsx`), one `requestAnimationFrame` loop; no animation library |
| Hosting | Any static Apache host (DirectAdmin/cPanel), no Node runtime |

Additional static companion routes inside the same bundle-split shell:

- **Meta Snapshot** (`/meta`, `/draft/meta`) — searchable/role-filtered view of OpenDota's rolling public win rates and pro pick/ban contest counts (no fabricated item builds or 7.42a-only claims).
- **Draft Blitz** (`/blitz`, `/draft/blitz`) — time-attack counter & combo drill (`45s` default clock, `+4s` on hit, `-5s` on miss, streak multipliers, `1–4` keyboard shortcuts, `localStorage` personal bests, and end-of-round Practice in Lab links) built strictly from curated mechanics, synergies, combos, and `>= 350`-game statistical matchups.

Runtime dependencies are only `react` and `react-dom`. Everything else is a dev dependency. There is no router, no icon package, no font package (fonts are self-hosted under `src/assets/fonts`) and no analytics.

---

## 3. Features and where they live

| Feature | Implementation |
|---|---|
| Captains Mode order, timers, RAP rounds, positions | `src/domain/rules.ts` (`CM_SEQUENCE_VERSION = 'cm-7.40+'`) |
| Draft state, command validation, history, restore | `src/domain/draft.ts` |
| Share encoding/decoding, patch/dataset warnings | `src/domain/share.ts` |
| Matchups, confidence, synergy, composition, lanes, recommendations, bans | `src/domain/analysis.ts` |
| Meta Snapshot ranking (rolling OpenDota pub & pro priority) | `src/domain/meta.ts` |
| Draft Blitz counter/combo drill engine & local records | `src/domain/blitz.ts` |
| Curated counters, synergy, combos, frictions | `src/data/mechanics.ts` |
| Editorial hero capabilities (all 128 heroes) | `src/data/heroProfiles.ts` |
| Hero roster and profile lookup | `src/data/heroes.ts` |
| Dataset access (matchups, meta) | `src/data/index.ts` |
| Homepage-safe dataset slice | `src/data/dataset.ts` |
| App shell, route boot, legacy hash migration | `src/App.tsx` |
| History routes (`/lab`, `/meta`, `/blitz`), base path, legacy redirect | `src/lib/router.ts` |
| Lazy Draft Lab route, local restore, mode URL sync | `src/components/LabShell.tsx` |
| Brand copy, socials, NaaB Tech attribution, nav | `src/config/site.ts` |
| Lab layout, mode tabs, picker targeting, mobile tabs | `src/components/LabPage.tsx` |
| Meta Snapshot view & rolling leaderboard filters | `src/components/MetaPage.tsx` |
| Draft Blitz time-attack game & review | `src/components/BlitzPage.tsx` |
| Board, turn rail, sides, positions, advantage bar | `src/components/DraftBoard.tsx` |
| Hero search, filters, used/banned states | `src/components/HeroPicker.tsx` |
| Analysis tabs, evidence cards, counters, synergy, bans | `src/components/AnalysisPanel.tsx` |
| Data/method dialog | `src/components/DataNotes.tsx` |
| Share dialog | `src/components/ShareDialog.tsx` |
| Ember Dota 2 emblem (canvas renderer) | `src/components/HeroScene.tsx` + `src/components/emberField.ts` + `src/components/dotaLogo.ts` |
| Footer, social buttons, copyright | `src/components/SiteFooter.tsx` + `src/components/SocialIcon.tsx` |
| NaaB Smurf brand mark | `src/components/BrandMark.tsx` |
| Home page sections and copy | `src/components/HomePage.tsx` |

**Non-negotiable boundary:** components never decide a draft rule. Illegal actions are rejected in `src/domain/draft.ts`; the UI only renders the result and shows a toast.

---

## 4. Branding, visual and product decisions to preserve

- Brand is **NaaB Smurf**; product is **NaaB Smurf Draft Lab**. Never shorten the wordmark to "SMURF". The folder name `naab-smurf` is not user-facing.
- Tagline: **Read the draft. Make the pick.**
- Interface language: **English only**. No language switcher.
- Visual direction: premium dark gaming aesthetic, near-black surfaces, crimson/red accent, restrained gold, Space Grotesk display + Inter UI. Tokens live in `src/styles/tokens.css`.
- **Hero visual:** a recognizable Dota 2 emblem (ragged tile, three lane cutouts) built from roughly a thousand embers on a Canvas 2D layer, with the geometry sampled at runtime from the path in `dotaLogo.ts`. Do **not** replace it with the brand crest, a shield, a generic emblem, or round glowing bubbles. The N crest in `BrandMark.tsx` is the header/footer/favicon identity and stays out of the hero.
- **Ember look:** tapered streaks drawn along each ember's velocity, hot amber cores, crimson bodies, bloom only for the brightest few percent, deep-crimson-weighted palette with restrained amber. No `shadowBlur`, no per-particle filters, DPR capped.
- Hero behaviour that must survive edits: idle flow field with rising draft, pointer turbulence plus reticle, one click burst with cooldown and reformation, adaptive density by viewport/capability, a single static frame under `prefers-reduced-motion`, and a runtime quality guard. Motion is written to the canvas and a few CSS variables in `rAF`; React must not re-render per particle.
- **No patch selector.** The old `Pre-7.42a - warn` option had no patch-specific data behind it and only downgraded confidence, so it was removed. Keep the informational chips (`Mechanics 7.42a verified`, `Stats 7.42 rolling — not patch-isolated`, dataset date) and `AnalysisContext.patch` (always the supported version) for share compatibility.
- **Quick Draft is the default entry.** `/lab` and every "Draft Lab" call to action open Quick Draft; a shared payload may restore its own mode, and a draft saved in another mode is offered in a footer-styled banner, not applied silently.
- **Trademark accuracy:** Dota 2 and its logo are Valve trademarks. The vector tracing comes from Simple Icons under **CC0-1.0**, which covers the *drawing*, not the trademark. The project claims no Valve endorsement and ships a non-affiliation notice in the footer and data dialog. Do not add language implying authorization.
- Accessibility basics are part of the product: skip link, focus-visible outlines, labelled controls, focus trap in dialogs, `aria-pressed` mode tabs, `aria-current` mobile tabs, reduced-motion support.

---

## 5. Game patch and dataset metadata (current)

| Field | Value |
|---|---|
| Dataset ID | `naab-2026.12.10` |
| Statistical patch | `7.42`, released 2026-11-18 |
| Source retrieved | 2026-12-10 |
| Game version | `7.42a`, released **2026-11-24** 23:39 UTC (Bex added **2026-12-09**) |
| Curated/patch review | **2026-12-10** |
| Heroes / CM pool | 128 / 127 |
| Directional matchup rows | 15,958 |
| Matchup games | 891,250 |
| Pairs with >= 50 games | 6,342 |

Read `gamePatch` (rules + curated mechanics) and `patch` (statistics) as **different things**. OpenDota matchup and hero-stat aggregates are rolling rather than patch-filtered (the `2026-12-10` pull blends matches across `7.42` and `7.42a` without isolating either cohort). Bex (`id: 150`, `cm_enabled: false`) was added on `2026-12-09` with no numbered balance patch. The UI therefore says `7.42a · stats 7.42 rolling` and never claims a 7.42a-only win rate. Tests assert both patch values, both dates and that the release date precedes the review date (`src/data/mechanics.test.ts`).

Patch 7.42a added no Captains Mode rule change; the 24-action order is unchanged. Its only draft-relevant curated addition was **Timbersaw Reactive Armor** gaining a stack from missed attacks, which was added as a counter to Phantom Assassin. Item/neutral changes are not modelled.

**Data limitations:** no rank-bracket split, no allied-pair win rates (so synergy is curated/modelled, never statistical), no patch-isolated cohort, provider window only partially documented. These are surfaced in the data dialog rather than hidden.

---

## 6. Important directories and entry points

```text
index.html                  Vite entry, meta/OG/JSON-LD, asset refs from BASE_URL
vite.config.ts              base: VITE_BASE || '/', React plugin, Vitest config
src/main.tsx                React root
src/App.tsx                 route state (/lab), share boot, persistence, lazy LabPage
src/lib/router.ts           base-aware history routes, legacy hash migration
src/config/site.ts          brand, socials, NaaB Tech, navigation
src/domain/                 rules, draft, analysis, share, mechanics, heroProfiles, types
src/data/                   dataset access + editorial profiles + generated JSON
src/components/             UI
src/styles/                 tokens, base, home, lab CSS
src/test/setup.ts           jsdom shims (geometry, rAF, matchMedia)
scripts/fetch-data.mjs      resumable OpenDota + Steam CDN fetch into data/cache
scripts/build-dataset.mjs   validated compact dataset into src/data/generated
scripts/check-data-update.mjs daily lightweight OpenDota change check for CI
src/components/AppErrorBoundary.tsx  render-error recovery screen (no blank page)
public/                     favicon.svg, og-cover.png, robots.txt, site.webmanifest, .htaccess, heroes/ (128 + icons)
.github/workflows/          CI, security scans, CodeQL, release drafter, daily data check
SECURITY.md                 static-site vulnerability disclosure policy
docs/                       design, research, architecture, deployment, testing, this file
screenshots/                captured production-build views referenced by docs
```

Generated files (`src/data/generated/*.json`) are committed on purpose: the build and tests must work without network access. Regenerate them only through the data scripts.

---

## 7. Install, run, test, build

Requires Node.js `^20.19.0 || >=22.12.0` (the Vite 8 floor, also enforced by `engines` in `package.json`) and npm. There is no `.env` and no API key.

```bash
npm ci                 # or npm install
npm run dev            # http://127.0.0.1:5173
npm run typecheck      # tsc --noEmit
npm run lint           # oxlint src scripts
npm test               # vitest run
npm run build          # typecheck + vite build → dist/ (base /)
npm run build:draft    # same, base /draft/ for shared hosting
npm run preview        # serve a root-base dist/ locally
npm run preview:draft  # serve the /draft/ dist/ locally
npm run test:browser   # headless Chrome audit of /draft/ dist/ across routes and viewports
```

Data tooling (network access needed; not required for normal development):

```bash
npm run data:fetch     # OpenDota + Steam CDN → data/cache
npm run data:build     # cache → src/data/generated + public/heroes
npm run data:update    # both
```

`npm run data:build` writes a **new dataset ID from today's date**. If you regenerate, update the patch metadata block in `scripts/build-dataset.mjs` and the docs table above, then re-run tests.

Verification conventions used in this repo: exact test count from the run (currently **208 tests in 22 files**, plus 0 lint warnings/errors across the `src` + `scripts` tree), real command exit codes, and browser checks against the *production build*, not the dev server.

---

## 8. Deploying `dist/` under `/draft/`

The production target is `https://your-domain.com/draft/` on shared hosting. Full guide: [deployment-shared-hosting.md](deployment-shared-hosting.md). Short version:

1. `npm run build:draft` (base `/draft/`; plain `npm run build` is only for a dedicated domain root). Optionally prefix `VITE_SITE_URL=https://your-domain.com` so `og:image`/`twitter:image` become absolute URLs instead of `/draft/og-cover.png`.
2. Upload the **contents** of `dist/` (not the folder) to `public_html/draft/`: `.htaccess`, `index.html`, `favicon.svg`, `og-cover.png`, `robots.txt`, `site.webmanifest`, `assets/`, `heroes/`.
3. Open `https://your-domain.com/draft/` — with the trailing slash — and `https://your-domain.com/draft/lab` for the lab.

The base path is part of the build (`vite.config.ts` reads `VITE_BASE`, `build:draft` passes `--base=/draft/`), and the router derives its own base from `import.meta.env.BASE_URL`. Asset URLs are absolute (`/draft/assets/…`) on purpose: relative URLs 404 on a refresh at `/draft/lab`. Routing is history-based, so `public/.htaccess` (copied into `dist/`) must ship with the build: it sets `DirectoryIndex`, `Options -MultiViews`, a file/directory passthrough and a scoped `RewriteRule . index.html` with `RewriteBase /draft/`, plus `no-cache` for the shell. Without it, `/draft/lab` works in-app but 404s on refresh.

Update order: upload new `assets/` first, overwrite `index.html` last, then purge host/CDN cache. Rollback = restore the previous `dist/` zip. The deployable folder has **no** Node, PHP, database or server process.

For a release package, zip the *contents* of `dist/` with hidden files included.

---

## 9. Environment assumptions and external dependencies

- **Build machine:** Node 20+, npm, internet access only for the optional data scripts.
- **Hosting:** static files over Apache; PHP/MySQL/Node are irrelevant. `mod_rewrite` **is** required for clean deep links (`/draft/lab` on refresh); without it the app loads at `/draft/` and in-app navigation works, but a direct hit on a nested route 404s. `mod_headers`, `mod_negotiation` and `mod_dir` helpers are optional (guarded by `<IfModule>`).
- **Runtime:** modern evergreen browser with ES2020 support; no polyfills shipped. `localStorage` is optional (failures are swallowed).
- **Data provider:** OpenDota public API (no key used). Steam CDN for hero images, downloaded once into `public/heroes`, never fetched by the browser from Valve.
- **Fonts:** self-hosted WOFF2 (Inter, Space Grotesk), no Google Fonts request at runtime.
- **No secrets, no accounts, no analytics, no cookies.** Nothing to configure per environment — the build is identical everywhere except the optional absolute OG/canonical URLs.

---

## 10. Known limitations and unverified areas

**Confirmed limitations (by design, documented in-product):**

- Draft Fit / Draft Advantage are heuristics; no calibrated win-probability model exists or is claimed.
- Statistics are all ranks and rolling; no bracket split, no patch-isolated cohort and no allied-pair win rates.
- Curated mechanics are editorial, reviewed for 7.42a; they are not extracted automatically from game files and must be re-reviewed each patch.
- Ranked All Pick cannot know hidden simultaneous picks or random system bans.
- The interface is English-only.
- History routing gives real `/lab` URLs, but every route still returns the same client-rendered shell; there is no prerendering or SSR, so search engines see the homepage markup for `/lab` until the JS runs.
- `og:image`/`twitter:image` are base-absolute paths (`/og-cover.png`, `/draft/og-cover.png`), not full URLs, because no production origin is configured. Build with `VITE_SITE_URL=https://your-domain.com` and the two image tags, `og:url` and `<link rel="canonical">` all become absolute (the plugin in `vite.config.ts` adds the last two only when the origin is set).

**Not verified in this environment:**

- Real DirectAdmin/cPanel upload, HTTPS/www redirects, host caching layers and `.htaccess` enforcement. Local verification used a static server emulating Apache at both `/` and `/draft/`, including the `/draft` → `/draft/` redirect.
- Physical phones/tablets and real touch input; iOS safe areas and virtual keyboard.
- Safari/Firefox; all browser checks used Chromium.
- Screen-reader audit and automated axe/Lighthouse runs.
- Live in-client verification of every 7.42a ability interaction; the curated layer was checked against the published notes, not the game client.

**Recommendations, not defects:**

- Set `VITE_SITE_URL` once the host is known and rebuild (the build warns loudly when it is unset, and `og:url`/canonical are emitted automatically with it). Release builds should always set it.
- If the dataset is refreshed, re-review curated mechanics and update the dataset/patch dates together.
- Moving draft ownership into the lazy lab route would shrink the initial chunk, but it is an architectural change, not a bug fix.

---

## 11. Non-obvious implementation details

- **The base path is part of the build.** `vite.config.ts` reads `VITE_BASE` (default `/`) and `VITE_SITE_URL` through Vite's `loadEnv` merged with the shell environment (shell wins) in its function form, so values in a `.env` file are honoured — top-level `process.env` reads in the config file would silently miss them because `loadEnv` runs after the config executes. `npm run build:draft` passes `--base=/draft/`, and `src/lib/router.ts` derives its base from `import.meta.env.BASE_URL`. Asset URLs are absolute on purpose (`/draft/assets/…`): with relative URLs a refresh at `/draft/lab` resolves assets against `/draft/lab/` and the page renders blank. Never reintroduce `base: './'`, and never hand-edit `index.html` asset paths. Release builds with `VITE_SITE_URL` set also emit a `sitemap.xml` (home/lab/meta/blitz) from the same origin+base.
- **Sticky lab offsets are measured, not assumed.** The lab status bar wraps to two rows at some widths/modes (e.g. All Pick ≈1440px, 84px tall), so `LabPage` publishes its measured height as `--lab-status-h` (ResizeObserver) and the sticky picker/analysis columns derive `top`/`max-height` from it. Do not hardcode pixel offsets for the status bar again.
- **Two patch fields, two meanings.** `DATASET.gamePatch` = game rules/curated mechanics; `DATASET.patch` = statistics snapshot. `DEFAULT_CONTEXT.patch` in `analysis.ts` uses `gamePatch`, and any other value triggers a visible mismatch warning plus a confidence downgrade. `share.ts` embeds `gamePatch` in the Envelope `p` field (dataset ID is `d`).
- **The CM order is `cm-7.40+`.** Seven opening bans, 2/3/2 picks, and the third ban phase alternates first/second. Tests assert all 24 turns and both first-pick mappings. Do not "fix" this to an older order without evidence.
- **State is one reducer-like command function.** Every draft mutation goes through `executeCommand`, which validates first and records a snapshot for undo (capped at 100). `reset` is undoable because `commit` restores history. Restored share/local data is re-validated: unknown heroes are dropped, duplicates removed, CM turns re-derived from the legal sequence, positions de-duplicated.
- **Hero IDs are stable; slugs are identity keys for curated content.** `mechanics.ts` references heroes by slug (`rattletrap`, not `clockwerk`; `zuus`, not `zeus`). A test validates every slug and ability name against the shipped roster.
- **Positions are per-team unique.** Picks normalize into a free position rather than creating an invisible duplicate, and changing a position swaps with the occupant.
- **The hero field is Canvas 2D, not SVG nodes.** `HeroScene.tsx` samples the path once with `isPointInFill` + `getPointAtLength`, builds the ember targets, then draws every frame through one context. The physics live in `emberField.ts`, which has no DOM dependency and is unit-tested in jsdom. Reduced motion draws a single frame and never starts the loop; mobile tiers and the runtime quality guard live in the component, not in CSS.
- **Homepage chunk isolation.** `src/data/dataset.ts` exposes only metadata so the home route does not pull the matchup table; `LabPage` is `React.lazy`. If you import `src/data/index.ts` from a home component, the split collapses.
- **Tests must not need the network.** All dataset assertions run against committed JSON and files on disk.
- **`.tmp/` is scratch space** for audit/capture scripts and is excluded from Vitest. Nothing there is part of the product or the deployable output.
