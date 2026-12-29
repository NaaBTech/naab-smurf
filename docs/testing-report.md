# Testing and validation report

Date: **2026-11-25** (original pass); §1 refreshed **2026-12-23**. Build: `npm run build` on Node 24.20.0 / npm 12.2.3, Windows.

This report separates what was executed from what was inspected. No live cPanel deployment, physical phone test, screen-reader audit, cross-browser matrix or Lighthouse run is claimed.

> **Section 1 describes the current build** (refreshed 2026-12-23 against the shipped dataset `naab-2026.12.17`). Sections 2–14 are dated passes kept for history: where they report earlier test counts, Nov-23 dataset counts, or hash routing, they describe that earlier build and not the shipped one. Exact test counts and bundle sizes are deliberately not pinned in §1 (or in the README/HANDOVER) — `npm run check:docs` forbids them there because they go stale on the next commit; run the commands for the live numbers.

## 1. Automated results

| Command | Result |
|---|---|
| `npm run typecheck` (`tsc --noEmit`) | **Pass** (exit 0) |
| `npm run lint` (oxlint) | **Pass** |
| `npx vitest run` | **Pass** (run it for the exact live count) |
| `npm run build` (root base `/`) | **Pass** (exit 0) |
| `npm run build:draft` (base `/draft/`) | **Pass** (exit 0) |
| `VITE_SITE_URL=https://example.com` throwaway build | **Pass** — `og:image`/`og:url`/canonical become absolute under the build base |
| Deep-link asset resolution (`/draft/lab?d=…`) | **Pass** — `/draft/favicon.svg` `200 image/svg+xml`, `/draft/og-cover.png` `200 image/png` |
| `dist/` artifact | Built per base; the shipped `.htaccess` `RewriteBase` is rewritten to the build base by the Vite plugin |
| Browser sweep (`npm run test:browser`, 3 viewports × 4 routes + reduced motion) | **Pass** |

Lint is a real npm script (`oxlint src scripts`), not a placeholder or a typecheck alias.

### Test files

The suites span the domain (`draft`, `analysis`, `blitz`, `meta`, `share`), the data layer (`dataset`, `mechanics`), the config (`site`), the lib (`router`, `keyboard`, `format`, `draftDrag`), the scripts (`check-data-update`, `check-docs`), and the components (`App`, `LabPage`, `LabShell`, `HomePage`, `MetaPage`, `BlitzPage`, `AnalysisPanel`, `CustomSelect`, `HeroScene`, `emberField`, `SiteFooter`, `ShareDialog`, `Toast`, `AppErrorBoundary`, `Modal`). Run `npm test` for the exact live count; it is the only count that cannot go stale.

*(Historical)* Regression tests were added during the audit and 7.42a compatibility pass (dataset integrity, app routing/persistence, explicit-position handling, two-team All Pick recording, keyboard undo/redo, malformed share payloads, and the Reactive Armor interaction). Later passes added the routing, footer, ember-field, Quick Draft and footer-navigation regressions; no existing test was weakened or deleted.

### Covered behaviour

- Exact 24-action CM sequence; both first-pick mappings; complete draft with 7 bans and 5 picks per side.
- Out-of-turn, wrong-action and duplicate rejection; no direct CM removal; side lock; undo/redo/reset.
- Explicit-position picks are normalised to a free slot instead of creating an invisible duplicate; restored logs derive turn and phase from the validated sequence.
- Quick Draft picks, replace/remove, flexible positions, position swap and side swap.
- Ranked All Pick 2/2/1 caps, 16 known bans, and revealed-pick recording for either team while `userSide` stays the player's identity.
- Share round-trip, strict malformed-payload rejection (mode/side/kind codes, integer turn bounds, tuple shapes, length caps), duplicate sanitisation and out-of-turn reconstruction.
- Local restore when the stored dataset id differs: the draft is restored and a warning is shown rather than silently discarded.
- Matchup confidence, Wilson intervals, shrinkage, missing pairs, composition, anti-synergy, lanes.
- Recommendation ranking, worst picks, bans, Draft Advantage, bracket and patch warnings, candidate ranking parity with the single-pass pool.
- Hero search/filter, keyboard focus and `/` shortcut, Ctrl/Cmd+Z and Shift+Z undo/redo outside inputs, mobile panel switching, share dialog, particle counts and reduced motion.
- Dataset integrity: 128 unique hero ids/slugs/names (127 CM-enabled), complete portrait and icon files, no dangling matchup ids, no reversed matchup rows, consistent wins/games, valid meta, CM availability and alias collisions.

## 2. Captains Mode order verification

The engine ships the **24-action 7.40+ order**:

- Kinds: `BBBBBBBPPBBBPPPPPPBBBBPP`
- Sides for a Radiant first pick: `RRDDRDDRDRRDDRRDDRRDRDRD`
- 7 bans and 5 picks per side; Radiant and Dire mirror the first-pick mapping.
- Turn order: `b1 b2 b2 b1 b2 b2 b1 P1 P2 b1 b1 b2 P2 P1 P1 P2 P2 P1 b1 b2 b1 b2 P1 P2`.

Valve's 7.34 rework defines the seven-ban opening, the 2/3/2 pick structure and the final two bans. The **third ban phase alternation** used here (`first, second, first, second`) matches the order in OpenDota's `cm24_7.40` draft format, which is what professional drafts have used since 7.40. Earlier code implemented this order but labelled it `7.34+`; the version string and documentation were corrected to `cm-7.40+`. Patch 7.42 did not change Captains Mode.

This is verified against the documented structure, OpenDota's draft format and the automated 24-turn assertions. Patch **7.42** did not change Captains Mode; the **7.42a** notes were re-checked on 2026-11-25 and contain no draft-rule change either. No live matchmaking-client capture or official patch-note line item for the 7.40 change was obtained, so the version label is scoped to the data format that implements it.

## 3. Data integrity

A standalone audit (`.tmp/data-audit.mjs`, run against the generated dataset) reported:

| Check | Result |
|---|---|
| Heroes | 127 |
| Unique ids / slugs / names | 0 duplicates |
| Portraits and icons on disk | 127 / 127 each |
| CM-enabled heroes | 127 / 127 |
| Directional matchup rows | 15,962 |
| Games represented | 941,350 |
| Invalid hero ids in matchups | 0 |
| Reversed-row inconsistencies | 0 |
| Win/game count inconsistencies | 0 |
| Invalid meta rows | 0 |
| Ambiguous aliases | 6 (`bm`, `wolf`, `es`, `sk`, `ss`, `vs`) — search returns multiple matches rather than guessing |

`src/data/dataset.test.ts` now enforces these invariants on every test run. The dataset is `naab-2026.11.23`, statistical patch **7.42**, retrieved 2026-11-23. Game rules and mechanics are verified for **7.42a**. OpenDota aggregates are rolling and not patch-isolated, which the UI states.

## 3.1 Patch 7.42a compatibility review

The complete official 7.42a notes (released 2026-11-24 at 23:39 UTC) were reviewed on 2026-11-25. The patch contains 39 hero updates, three item updates (Bloodslinger, Eye of Skadi, Greater Horn of Battle), one neutral-item update (Safety Bubble), one neutral-creep update (Radigull) and two global-mechanic changes (reflected vector-targeted abilities, Smoke of Deceit neutral behaviour).

**Draft-relevant change added**

- **Timbersaw — Reactive Armor:** attacks that miss Timbersaw now grant a Reactive Armor stack. Added a curated counter against Phantom Assassin: Blur's evasion no longer denies Timbersaw's durability. No numeric value was modelled.

**Changes reviewed and found not to invalidate existing curated content**

- Abaddon (Withering Mist, Aphotic Shield cooldown, talent), Beastmaster (Thunderhide health/MR/Slam), Brewmaster, Bristleback, Broodmother, Centaur, Chaos Knight, Dazzle, Enigma, Faceless Void, Grimstroke, Gyrocopter, Huskar, Juggernaut, Kez, Largo, Lina, Lone Druid, Lycan, Medusa, Meepo, Morphling, Naga Siren, Nature's Prophet, Necrophos, Omniknight, Phantom Assassin, Phantom Lancer, Primal Beast, Riki, Sand King, Shadow Demon, Shadow Shaman, Snapfire, Sven, Timbersaw, Troll Warlord, Visage and Wraith King.
- Item and neutral changes are not modelled by the curated layer, so they required no edits.
- The vector-reflection rule affects reflected Walrus Kick, Nightmare and Rebound; no shipped curated interaction claims a reflected-vector direction, so none was rewritten.
- Morphling's Aghanim's Scepter interaction changes remove extra casts on named abilities; no shipped curated edge claimed those interactions.

**Statistical freshness decision:** the 2026-11-23 snapshot was retained. It was retrieved one day before 7.42a shipped, so it cannot contain any 7.42a-era match; a refresh would still be rolling and would not be attributable to 7.42a, so relabelling it would be false precision. The UI now displays game version `7.42a` with `stats 7.42 rolling` and the data dialog explains both dates.

## 4. Analysis engine review

Changes made after review:

- `recommendPicks` and `worstPicks` each rebuilt composition dimensions and anti-synergy labels up to ten times per panel update. A single `EvaluationPool` now computes them once, and `rankCandidates` returns both lists from one evaluation pass. The wrappers keep the old public API.
- The lane model no longer adds curated mechanical edges twice (they are already part of the curated/mechanical counter evidence it consumes).
- Ban confidence is derived from observed sample size instead of a fixed cap-only path, so a ban with no statistical backing no longer reads as `limited` by default.
- Dead exports and unused parameters were removed (`allMechanicalPairs`, `countBans`, `formatScore`, `scoreTone`, `positionUsage`, `phaseSummary`, `cmActionAt`, `expandLog`, `heroBySlug`, `datasetWarnings`).

Microbenchmark (`.tmp/bench-analysis.ts`, headless Node, median of repeated runs, full fixture draft):

| Work | Before | After |
|---|---:|---:|
| `recommendPicks` | 31.1 ms | 19.6 ms |
| `worstPicks` | 23.8 ms | 11.4 ms |
| Full analysis panel (picks + worst) | 45.2 ms | 24.3 ms |

These are CPU-only microbenchmarks, not browser Interaction-to-Next-Paint or field measurements. They show the repeated-work removal, not a user-perceived latency guarantee.

No statistical model, win probability or fabricated statistic was added. Evidence categories remain separated and labelled: statistical (with games, Wilson interval, shrinkage and confidence), curated synergy, mechanically inferred, and modelled/heuristic.

## 5. Production build and subdirectory deployment

```text
dist/index.html                              2.79 kB   (1.04 kB gzip)
dist/assets/index-*.css                     44.66 kB   (9.87 kB gzip)
dist/assets/index-*.js                     384.81 kB (117.00 kB gzip)
dist/assets/LabPage-*.css                   45.06 kB   (8.42 kB gzip)
dist/assets/LabPage-*.js                  313.15 kB (100.30 kB gzip)
dist/assets/inter-latin*.woff2              48.25 kB
dist/assets/space-grotesk*.woff2            22.28 kB
dist/og-cover.png                          443.79 kB (1200x630)
```

A local static server mapped `dist/` to `/draft/` and returned 200 for the entry document, both CSS files, both JS chunks, both fonts, `favicon.svg`, `og-cover.png`, a portrait and an icon. In the browser pass every request stayed under `/draft/` (`assetsOutsideBase: 0`), the lazy chunk and stylesheet executed, and `?d=...` share links plus a direct `/draft/#/lab` load both rendered. This is a local static-server test, not a real Apache/cPanel deployment.

No absolute `/assets/...` path is emitted; `base: './'` and hash routing keep the build portable to any nested WordPress subdirectory.

## 6. Responsive, visual and accessibility pass

Captured from the production build with headless Chromium. Seven home viewports (1440×900, 1280×720, 1200×630, 1024×768, 768×1024, 390×844, 320×568) and five lab viewports (1440×900, 1280×720, 1024×768, 768×1024, 390×844):

- `scrollWidth === innerWidth` at every viewport: **0 horizontal overflow**.
- **0 console or uncaught JS errors**; **0 failed resource requests**.
- **0 images without alt**, **0 buttons without an accessible name**, **0 duplicate ids**, exactly one `H1` per page, `<main tabindex="-1">` present for the skip link.
- The data dialog is present and focusable, sets `overflow: hidden` on the body and moves focus into the panel.
- Analysis tabs expose `role="tab"` / `aria-selected` / `aria-controls` with `role="tabpanel"` panels.
- Mode tabs use a labelled `role="group"` with `aria-pressed`; the 320 px header no longer wraps the wordmark.
- Reduced motion: `hero-scene is-static`, **800** static emblem particles, no requestAnimationFrame loop and no pointer listeners.
- Keyboard: `/` focuses hero search, arrow keys move through grid results, Enter selects, Escape closes the dialog, Ctrl/Cmd+Z and Shift+Z undo/redo unless focus is in a text field. These are covered by UI tests.

Measured contrast (headless Chromium, computed colours against the rendered background):

| Element | Size | Ratio |
|---|---:|---:|
| Hero lead | 15 px | 11.32 |
| Hero footnote | 10 px | 5.47 |
| Eyebrow | 9.5 px | 11.19 |
| Hero rail (decorative, aria-hidden) | 7.5 px | 5.28 |
| Scene caption (decorative) | 6.5 px | 5.28 |
| Site nav links | 11 px | 7.28 |
| Footer legal | 8.5 px | 5.47 |

No automated axe/Lighthouse run, screen-reader pass, or real touch-device test was performed. Contrast was computed from live styles, not from a design token sheet.

### Visual defects found and fixed in this pass

- **Narrow header:** at 320 px the `NaaB Smurf` wordmark wrapped to four cramped lines inside the fixed header. Below 380 px the lockup now keeps the wordmark on one line, hides the secondary `DOTA 2 DRAFT LAB` line and tightens header padding.
- **Mobile status clipping:** the games chip was scrollable but visually cut off. The status meta row now wraps, and the analysis tab count badges are hidden on mobile so five tabs fit without clipping.
- **Long disabled action:** the recommendation button showed the full sentence "Lineup full — adjust a slot on the board." at 7.5 px. It now shows "Lineup full" with the full sentence kept as the `title`.
- **Undersized analysis text:** the smallest dimension, lane and counter helper text was 6.5–7 px. It is now 7.5 px; the overall dense lab typography is a deliberate trade-off, not a WCAG failure.
- **Low-contrast decorative labels:** the hero rail measured 1.66:1 and the scene caption 1.79:1. Both are now 5.28:1.
- **Duplicate-position risk:** an explicit pick position could collide with an occupied slot and leave a hero rendered in one slot while stored twice. Picks now normalise to a free position.
- **Stale CM log metadata:** restored drafts kept log turn/phase values from the payload; they are now derived from the validated sequence.
- **Share payload coercion:** malformed payloads were partially coerced. Decoding now rejects wrong mode/side/kind codes, non-integer or out-of-range turns, bad tuple shapes and oversized payloads.

## 7. Hero animation

The particle system was reviewed for cost and stability:

- Targets are sampled once from the SVG path (`isPointInFill` plus boundary points); the frame loop mutates SVG transforms and CSS variables directly, so React does not re-render per particle.
- Springs are damped toward home targets, which bounds drift. An 8-second idle soak previously measured bounds 391.6 → 393.1 units and a 3.1-unit centroid shift.
- Density adapts by viewport and capability; a frame-budget watchdog drops dust and connection lines when frames run long.
- Reduced motion removes dust, pointer listeners and the animation loop while keeping the sampled emblem static.
- Earlier headless software-rendered measurements: 45 fps idle at 880 particles (1280×720); adaptive mobile 60.4 / 21.6 / 10.6 fps unthrottled / 4× / 6× CPU at high capability, and 60.3 / 26.1 / 19.6 fps on the low tier. These are not field FPS.

## 8. Security and privacy

- The app makes no runtime API calls; all statistics and images are bundled.
- Share payloads are treated as hostile input and length-capped. Unknown heroes are dropped, duplicates removed and illegal turns rejected.
- No `dangerouslySetInnerHTML`, no remote script, no analytics, no accounts, no cookies, no personal data.
- `localStorage` only stores the draft core, dataset id and patch. It is cleared by the user via the normal browser controls.
- No secrets or API keys exist in the bundle (no server integration exists).
- Dependency tree is small (`react`, `react-dom`, Vite/Vitest/oxlint/TypeScript tooling); no dependency audit tool was run.

## 9. Not tested / limitations

- **No real cPanel/Apache deployment.** Subdirectory paths and browser loading were verified with a local static server.
- **No physical mobile device or real touch test.** 320–430 px layouts were inspected in Chromium; safe areas, iOS chrome and virtual-keyboard behaviour were not.
- **No video of the pointer animation or burst.** Live pointer and click frames were captured and measured earlier.
- **Headless performance only.** All FPS figures come from software-rendered headless Chromium (with CDP CPU throttling for the mobile comparison), not a physical phone or field INP/LCP.
- **No physical OS reduced-motion setting.** The media query was emulated through CDP and genuinely activated.
- **No screen-reader or automated accessibility audit.** Semantic controls, labels, focus handling and contrast were checked live; NVDA/VoiceOver/axe were not run.
- **No Firefox/Safari test.** Chromium only.
- **No calibration validation.** Draft Fit is a heuristic; no accuracy, Brier score or reliability diagram is claimed.
- **No real user testing.**
- **No canonical/absolute social URL.** The host is unknown; `og:image` is relative and will need an absolute URL for most crawlers.
- **CM 7.40 third-ban-phase source.** Matches OpenDota's `cm24_7.40` format and the automated assertions; no official patch-note line item was captured.

## 10. Deployment-readiness pass (2026-11-25) — historical

> Historical: the lint and test counts below (39 files, 8 files / 65 tests) belong to that pass. See §1 for the current build (§13 is a dated 2026-11-25 pass, not current).

A focused deployment check was run after the 7.42a compatibility pass. Command results: `npm run typecheck` exit 0, `npm run lint` 0/0 on 39 files, `npx vitest run` 8 files / 65 tests pass, `npm run build` exit 0. `npm ls --depth=0` reported a complete, valid dependency tree, so the installed tree matches `package-lock.json`; a from-scratch `npm ci` was not re-run because it would only reinstall the same locked versions.

A local static server exposed the **same `dist/` at both `/` and `/draft/`** (with Apache-style `/draft` → `/draft/` 301 that preserves the query and hash). Verified in headless Chromium at 1280×900:

| Case | Result |
|---|---|
| `/` homepage | 200, hero rendered, 0 console errors, 0 failed requests, 0 requests outside `/` |
| `/#/lab` direct | 200, lab rendered, lazy `LabPage-*.js` + `.css` loaded |
| `/?d=…` share | 200, lab restored, share query consumed, URL becomes `/#/lab` |
| `/draft/` homepage | 200, hero rendered, all requests under `/draft/` |
| `/draft/#/lab` direct | 200, lab rendered, lazy chunk + stylesheet loaded from `/draft/assets/` |
| `/draft/?d=…` share | 200, lab restored, all requests under `/draft/` |
| Refresh `/#/lab` and `/draft/#/lab` | Lab survives F5 at both roots |
| `/draft#/lab` (no trailing slash) | 301 → `/draft/`, hash preserved, lab rendered |
| Share URL generated inside `/draft/` | `pathname=/draft/`, `?d=` present, hash cleared |
| Explicit asset requests (both bases) | Both JS chunks, both CSS files, both `.woff2`, portrait, icon, `favicon.svg`, `og-cover.png` all 200 with correct MIME |
| Non-existent path (`/draft/lab`) | 404, no accidental SPA fallback that would mask a missing file |

Configuration confirmed: `base: './'` emits only relative references (`./assets/…`, `./favicon.svg`, `./og-cover.png`), portrait paths in `heroes.json` are relative (`heroes/<slug>.png`), and no bundle, HTML or CSS contains `localhost`, `127.0.0.1`, a Windows path, `/src/` or a source map reference. No `node_modules`, source, cache, `.map` or env file is present in `dist/`.

Two small deployment corrections were made: an empty, unreferenced `public/fonts/` folder was removed (it was producing an empty `dist/fonts/`), and a minimal `public/.htaccess` was added so the shell is served as the directory index and is never cached while hashed assets keep their filenames. It contains no rewrite rules and no MIME overrides.

Not performed: upload to a real DirectAdmin/cPanel account, HTTPS/CDN redirect behaviour, host caching layers, PHP/handler configuration, a from-scratch `npm ci` in a clean container, and a second browser engine.

## 11. Stabilization and handover pass (2026-11-25) — historical

> Historical: 39 linted files and 8 files / 65 tests describe that pass, not the current build.

A final repository-state audit was run against the current source, generated data and production build. Results:

| Command | Result |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm run lint` | 0 errors / 0 warnings, 39 files |
| `npx vitest run` | 8 files, **65 tests** pass |
| `npm run build` | exit 0 |
| Data audit (`.tmp/data-audit.mjs`) | 127 heroes, 15,962 directions, 941,350 games, 0 invalid rows, 0 missing portraits, 6 intentional ambiguous aliases |
| Browser audit, production build at `/` and `/draft/` | 5 home viewports (1440/1280/768/390/320), full 24-action CM draft, Quick Draft add/move/remove, All Pick 2/4/5 phase caps, enemy-side recording, known bans, share round-trip, local restore, invalid share, empty search, mobile tabs, keyboard focus |
| Console / request failures in all browser passes | 0 JS errors, 0 failed requests, 0 requests outside the deployment base, 0 horizontal overflow |

**Corrections made in this pass**

- **Patch release date.** `gamePatchReleased` was `2026-11-25`, but Valve shipped 7.42a at **23:39 UTC on 2026-11-24** (the review ran on the 25th). Corrected in `src/data/generated/dataset.json`, `scripts/build-dataset.mjs`, the data dialog, the dataset test (which now also asserts release < review) and the docs.
- **Patch-alignment wording.** Because the snapshot was retrieved on 2026-11-23, one day *before* 7.42a existed, the copy now states that the sample contains no 7.42a-era matches, instead of only saying it is not patch-isolated.
- **Item classification.** The 7.42a summary now lists three items (Bloodslinger, Eye of Skadi, Greater Horn of Battle), one neutral item (Safety Bubble) and one neutral creep (Radigull), matching the official notes.
- **Docs.** Added `docs/HANDOVER.md` and `AGENTS.md`; updated the README, pipeline doc, data-source evaluation, competitor note and this report.

**Verified identity and data state:** brand `NaaB Smurf` with no "SMURF"-only string, particle Dota 2 emblem sampled from `dotaLogo.ts`, hero crest only in header/footer/favicon, game version `7.42a` with statistical patch `7.42 rolling`, dataset `naab-2026.11.23`, `cm-7.40+` sequence. Lint is a real oxlint script, not an alias.

**Release package:** `release/naab-smurf-draft-lab.zip` contains the contents of `dist/` (264 files, ~11 MB) including `.htaccess`, with `index.html` at the archive root.

Still not performed (unchanged from section 10): real DirectAdmin/cPanel upload, physical-device testing, Safari/Firefox, screen-reader/axe audit, and in-client verification of each 7.42a ability interaction.

## 12. Experience pass — ember hero, clean routing, footer (2026-11-25)

### Command results (this build)

| Command | Result |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm run lint` (`oxlint src scripts`) | exit 0 — 0 warnings, 0 errors, 48 files |
| `npx vitest run` | exit 0 — **12 files, 94 tests** |
| `npm run build` (base `/`) | exit 0 |
| `npm run build:draft` (base `/draft/`) | exit 0 |

Bundle after the pass: `index` 394.61 kB / 121.49 kB gzip, `LabPage` 314.09 kB / 100.52 kB, CSS 47.86 kB / 10.51 kB and 45.64 kB / 8.56 kB. The canvas field replaced ~1,000 SVG nodes with one surface, so the added hero code costs little in bytes.

### Test files

`draft` 20, `analysis` 17, `router` 8, `App` 7, `mechanics` 7, `emberField` 6, `SiteFooter` 6, `HomePage` 6, `dataset` 5, `LabPage` 5, `HeroScene` 4, `site` 3 — 94 total in 12 files. No existing test was deleted or weakened; `HeroScene` assertions moved from SVG node counts to canvas state, which is the same behaviour measured against the new renderer.

New regression coverage: history routing and base-path building, legacy `#/lab` migration with the `?d=` payload preserved, popstate/hashchange handling, Quick Draft as default entry and reset target, a saved Captains Mode draft not overriding the default, all five footer socials in disabled and configured states, the computed copyright line, the NaaB Tech link only when configured, and the ember field's counts, dispersion/reform, burst cooldown, pointer turbulence, settling and dust culling.

### Browser pass (production `/draft/` build)

- `/draft/` — homepage renders, canvas paints, wordmark and CTAs visible, footer present, fonts loaded, no broken images, no horizontal overflow at 1280×800 or 390×844.
- `/draft/lab` — direct load renders the lab with **Quick Draft** selected and the two informational chips (`Mechanics 7.42a verified`, `Stats 7.42 rolling`); no patch selector exists.
- Refresh on `/draft/lab` — renders again (rewrite fallback in place).
- Legacy `/draft/#/lab` — redirected to `/draft/lab`, lab rendered, asset base still `/draft/`.
- Share — dialog produces `/draft/lab?d=…`; opening it restores the draft, then the payload is stripped to a clean `/draft/lab`.
- Footer at 1280 — five social buttons disabled (`aria-disabled`, no href), `© 2026 NaaB Smurf. All rights reserved.`, `Powered by NaaB Tech`, dataset disclosure, no overflow.
- Ember field — pointer state shows the reticle and a cavity; click state shows the shockwave and outward embers. Zero console errors in every load.

### Hero measurements

Desktop: 1,090 embers (1,000 emblem + 90 dust) in a 621² CSS-px canvas at DPR 1, ~764 canvas calls and **~2.9 ms** of canvas API time per frame. The preview panel throttles `requestAnimationFrame` (an empty page measured ~32 fps), so the field's ~41 fps there is relative, not a device FPS claim. Mobile at 390 px builds 626 embers and has no pointer listeners.

### Captures

`screenshots/naab-home-desktop-1280.png`, `naab-home-mobile-390.png`, `naab-home-footer-1280.png`, `naab-hero-pointer-1280.png`, `naab-hero-burst-1280.png`, `naab-lab-desktop-1280.png`, `naab-lab-mobile-390.png`. Desktop captures are downscaled by the preview panel (759 px bitmap from a 1280 px layout). The analysis/dialog stills from earlier passes were kept because this pass did not change those panels.

### Not verified in this pass

- No physical phone or tablet, no touch input, no Safari/Firefox.
- Reduced motion was verified by tests and component state (single frame, no rAF loop), not captured as a still.
- No real DirectAdmin/cPanel host was used; the rewrite was verified through a local static server that applies the same SPA fallback, not through Apache.
- No screen-reader or axe/Lighthouse run.
- Continuous animation was observed in the preview, not recorded as video; reformation timing is asserted in tests rather than measured on video.

## 13. Final release polish (2026-11-25)

Four scoped fixes, no product behaviour changed: the Open Graph card, base-aware favicon/OG paths, footer navigation from `src/config/site.ts`, and the drift in this report.

### Results

| Command | Result |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm run lint` | 0 warnings, 0 errors, 48 files |
| `npx vitest run` | 12 files, **95 tests** pass (one new footer-navigation test) |
| `npm run build` | exit 0 |
| `npm run build:draft` | exit 0 |

### Generated HTML

| Build | `og:image` / `twitter:image` | `favicon` | JS |
|---|---|---|---|
| root (`/`) | `/og-cover.png` | `/favicon.svg` | `/assets/index-*.js` |
| `/draft/` | `/draft/og-cover.png` | `/draft/favicon.svg` | `/draft/assets/index-*.js` |
| `/draft/` with `VITE_SITE_URL=https://example.com` | `https://example.com/draft/og-cover.png` | `/draft/favicon.svg` | unchanged |

`index.html` now uses `%BASE_URL%` for the icon and both social images, so no path is document-relative. Verified over HTTP from the deep link: `/draft/lab?d=abc` returns the shell with `/draft/favicon.svg` → `200 image/svg+xml` and `/draft/og-cover.png` → `200 image/png`, plus `/draft/assets/index-*.js` `200 text/javascript`.

### Open Graph card

`public/og-cover.png` was replaced with a 1200×630 capture of the current `/draft/` production build at that exact viewport (local Chrome over CDP, DPR 1): brand lockup, `Patch 7.42a`, the headline, lead, both CTAs, the dataset stats and the ember-formed Dota 2 emblem with its wordmark. 375 KB PNG. The caption “move the cursor…” is hidden for the still, since it is instructional chrome that only makes sense on the live page. `og:image:alt` describes the new composition.

### Footer navigation

`SiteFooter` now maps `SITE.footerNav` (Dota 2 `#dota2`, Method `#method`, Data `#data`) instead of hardcoded anchors; those three ids exist in `HomePage.tsx`. The “Limitations” button (dialog callback, not a link) and the social row are unchanged. A new test asserts the rendered links equal the config, which makes `src/config/site.ts` the only source for that navigation.

### Not verified

- No real host, CDN or social crawler fetch of the new card; the absolute-origin mode was verified by inspecting build output, not by deploying.
- Root-build browser pass was not repeated in this polish pass (only the HTML and HTTP asset paths were checked); the last full browser run is §12.

## 14. Finalization pass — release QA (2026-11-25)

Full browser sweep (`.tmp/qa-sweep.mjs`, local Chrome over CDP, production `/draft/` build): 8 viewports × 2 routes = 16 page loads, plus a `prefers-reduced-motion` pass. Collected: horizontal overflow, clipped text, controls under 24×24 CSS px, off-screen content, console exceptions, `console.error`, failed requests, and the hero canvas size per viewport.

| Finding | Severity | Fix |
|---|---|---|
| Primary hero CTA started at y 573 in a 568 px viewport (below the fold at 320×568) | High | Short/narrow-phone media query: emblem capped at 244 px, tighter lead/actions/stats rhythm and no scene caption. CTA now starts at y 513. |
| Nine controls under the 24 px target minimum: footer column links (13 px), “Why this pick?” (14 px), “Data & method” (10 px), “Read the limits” (10 px), header links (14 px), position pills (21 px), text buttons in cards, filter selects (23 px) | Medium (WCAG 2.5.8) | Padding/min-height on those specific controls; header links use `padding-block` so the mobile `display: none` still wins. |
| A render error left a blank page | Medium | `AppErrorBoundary` with a recovery screen; a new test asserts it renders instead of throwing. |
| Canvas kept its old DPR after the window moved to another display (blurry field until reload) | Low | Window `resize` now re-reads the backing store and repaints a paused scene. |
| No crawler metadata beyond the OG tags; no `og:url`/canonical | Low | `public/robots.txt`; the Vite plugin adds `og:url` + `<link rel="canonical">` when `VITE_SITE_URL` is set. |
| Self-inflicted: an unscoped `.site-nav a` rule un-hid the desktop nav at 320 px and pushed the header CTA off-screen | Caught in QA | Replaced with padding-only expansion; re-verified in the sweep. |

Screenshots from the run are in `.tmp/qa/` (`<width>x<height>.png`, `-lab` variants, `1280x720-reduced.png`).

### Data audit

`.tmp/data-audit-final.mjs` walks the shipped JSON: 127 heroes (127 in the CM pool), 316 aliases, 765 abilities, unique ids and slugs, every portrait and icon present on disk, 15,962 directional rows, 941,350 games (matching dataset metadata), 0 self-pairs, 0 rows with wins > games, 0 asymmetric game counts, and every reverse pair summing exactly to the shared game count. 40 of 16,002 possible directions have no sample; those pairs are handled as “no sample”, not as fabricated evidence.

### Performance

Cold-cache probe (`.tmp/perf-probe.mjs`): home 6 requests / ~201 KB (118 KB JS, 11 KB CSS, 69 KB fonts), FCP ~0.5 s at 390 px and ~1.0 s at 1280 px; lab 12 requests / ~333 KB at 390 px and 54 requests / ~3.2 MB at 1280 px, where the visible hero-portrait grid dominates. The lab chunk (314 KB raw / 100 KB gzip) only loads on `/lab`; portraits are lazy and async-decoded.

### Commands (this pass)

| Command | Result |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm run lint` | 0 warnings, 0 errors, 50 files |
| `npx vitest run` | 13 files, **96 tests** pass |
| `npm run build` / `npm run build:draft` | exit 0 / exit 0 |

### Not verified

- No real host, CDN, social-crawler fetch, screen reader, axe/Lighthouse run or non-Chromium engine.
- Portrait weight on a cold desktop cache is measured but not optimised further; the assets are Valve-sourced 256×144 PNGs.
- `og:url`/canonical only exist in a build made with `VITE_SITE_URL`, and no production origin is configured here.
