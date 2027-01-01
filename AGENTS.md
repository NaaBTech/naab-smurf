# Project instructions — NaaB Smurf Draft Lab

Read `docs/HANDOVER.md` before changing anything. It is the authoritative description of the project, its data and its constraints.

## Hard constraints

- Brand is **NaaB Smurf** / **NaaB Smurf Draft Lab**. Never reduce it to "SMURF".
- Keep the hero as an **ember-formed Dota 2 emblem** — `HeroScene.tsx` (Canvas 2D renderer), `emberField.ts` (headless physics), `dotaLogo.ts` (vector geometry). The N crest is the header/footer/favicon mark, not the hero.
- The product is **static**: no backend, database, Docker, VPS, Node server or runtime API. Deployment is the contents of a build under `/draft/` on Apache shared hosting.
- Two builds exist and they are not interchangeable: `npm run build` (base `/`, routes `/`, `/lab`, `/meta`, `/blitz`) and `npm run build:draft` (base `/draft/`, routes `/draft/`, `/draft/lab`, `/draft/meta`, `/draft/blitz`). `vite.config.ts` reads `VITE_BASE`; the router derives its base from `import.meta.env.BASE_URL`. Never reintroduce relative asset paths (`base: './'`) — a refresh on `/draft/lab` would resolve assets one level too deep.
- Routing is **history-based**, so deep links need the shipped `public/.htaccess` fallback (scoped to `/draft/`, never copied to the WordPress root). Legacy `#/lab` links must keep redirecting with their `?d=` payload.
- Brand copy, social URLs, the NaaB Tech URL and navigation (header **and** footer, via `SITE.headerNav` / `SITE.footerNav`) live only in `src/config/site.ts`. Never invent a social destination: an unset `url` must stay a disabled "Soon" control.
- `index.html` references the favicon, `og:image` and `twitter:image` through `%BASE_URL%`, never `./…`, so both deployment bases resolve them from every route (including `/draft/lab`). Absolute social URLs, `og:url` and the canonical link come from `VITE_SITE_URL` at build time; the production origin `https://naabsmurf.ir` (domain chosen 2027-01-01, not yet registered/live) lives only in the tracked `.env.production` — do not hardcode it elsewhere, and subdirectory builds must override `VITE_SITE_URL`. The sitemap is root-only, matching the root canonical.
- Keep the app inside `AppErrorBoundary` (`src/components/AppErrorBoundary.tsx`): a render error must show the recovery screen, never a blank page. It never clears storage by itself.
- Controls need a 24×24 CSS-px target; the browser sweep (`scripts/qa-browser.mjs`, `npm run test:browser`) flags anything smaller. Decorative micro-text is exempt, real buttons and links are not.
- Draft Lab entry is **Quick Draft** by default; shared payloads may restore their own mode, and a draft saved in another mode is offered in a banner rather than applied silently.
- The patch `<select>` was removed deliberately: there is no patch-isolated data behind it. Keep the informational chips (`Mechanics 7.42a verified`, `Stats 7.42 rolling — not patch-isolated`, dataset date) instead.
- Dota 2 is a Valve trademark; the CC0 Simple Icons tracing grants no trademark rights. Do not imply endorsement.
- Do not relabel the rolling OpenDota statistics as 7.42a-isolated. `DATASET.gamePatch` (7.42a rules/mechanics) and `DATASET.patch` (7.42 rolling stats) are different fields with different copy.
- Draft rules belong in `src/domain/draft.ts`, never in components. The CM order is `cm-7.40+`; do not change it without reliable evidence.
- Do not weaken, delete or skip tests to get a green run, and do not add features outside the Dota 2 draft-tool scope.

## Commands

```bash
npm run dev        # Vite default http://localhost:5173 (no server.host pinned)
npm run typecheck
npm run lint
npm test
npm run build       # → dist/ with base /
npm run build:draft # → dist/ with base /draft/ (shared hosting)
npm run test:browser # browser sweep against the /draft/ dist
npm run data:check   # lightweight OpenDota change check (network)
npm run check:docs   # docs/dataset consistency guard (--write to refresh anchored values)
```

## Data

Generated JSON in `src/data/generated/` is committed so tests and builds work offline. Regenerate only through `npm run data:update` (it always refreshes the cache; a patch-label change without `--refresh` fails rather than relabelling old statistics) and keep `scripts/build-dataset.mjs` metadata (dataset ID, statistical patch, game patch, dates) consistent with the docs and `src/data/mechanics.test.ts`. After a data refresh run `node scripts/check-docs.mjs --write` so the anchored doc values follow the dataset.

## Verification standard

Report actual command results, actual test counts and the production build output. Browser checks run against `dist/`, not the dev server. Never claim a real DirectAdmin/cPanel, physical-device or cross-browser test that was not performed.
