# cPanel / WordPress subdirectory deployment

> Practical handover version, including DirectAdmin, root vs. `/draft/` behaviour, update and rollback: [deployment-shared-hosting.md](../deployment-shared-hosting.md). This page keeps the WordPress-specific detail.

The production artifact is a static `dist/` folder. It needs no Node.js process, no database, no PHP, no Docker and no API proxy. It can be uploaded beside an existing WordPress installation without modifying WordPress core, themes or plugins.

## 1. Build locally

Requirements: Node.js `^22.22.2 || ^24.15.0 || >=26.0.0` (enforced by `engines` in `package.json`) and npm.

```bash
npm ci
npm run lint
npm test
npm run build:draft   # base /draft/ — for a subdirectory deployment
# npm run build       # base / — only for a dedicated domain root
```

Both scripts run `tsc --noEmit` first, then Vite. If the build fails, do not upload a partial `dist/`.

The base path is part of the build, not a hand edit:

```bash
npm run build:draft                    # --base=/draft/
VITE_BASE=/draft-lab/ npm run build    # any other subdirectory
```

`vite.config.ts` reads `VITE_BASE` (default `/`) and `VITE_SITE_URL` through Vite's `loadEnv` merged with the shell environment (shell wins) in its function form, so values in a `.env` file are honoured — a top-level `process.env` read would silently miss them. `src/lib/router.ts` derives its base from `import.meta.env.BASE_URL`, so asset URLs and route matching always agree. Asset requests are **absolute** (`/draft/assets/…`), which is deliberate: relative URLs break on a refresh at `/draft/lab`, because the browser would resolve them against `/draft/lab/`.

The folder name in the build and the folder you upload to must match. A `/draft/` build uploaded to `/draft-lab/` loads neither its assets nor its routes.

Output:

```text
dist/
  index.html
  .htaccess             (SPA fallback + security/cache headers; upload as-is)
  assets/index-<hash>.js
  assets/index-<hash>.css
  assets/vendor-react-<hash>.js
  assets/LabShell-<hash>.js/css   (Draft Lab, lazy)
  assets/MetaPage-<hash>.js      (Meta Snapshot, lazy)
  assets/BlitzPage-<hash>.js     (Draft Blitz, lazy)
  assets/data-<hash>.js          (roster/matchup/ability chunks)
  assets/inter-latin-<hash>.woff2
  assets/space-grotesk-latin-<hash>.woff2
  heroes/*.png
  heroes/icons/*.png
  abilities/*.png
  favicon.svg
  favicon.ico
  icon-192.png
  icon-512.png
  og-cover.png          (1200x630 social preview card)
  robots.txt
  site.webmanifest
  sitemap.xml           (only when built with VITE_SITE_URL)
```

`index.html` references `og-cover.png` and `favicon.svg` through `%BASE_URL%`, so the built HTML asks for `/draft/og-cover.png` and `/draft/favicon.svg` from every route (a relative `./og-cover.png` would break on `/draft/lab`). Upload `og-cover.png` beside `index.html`. Those are paths, not full URLs: build with `VITE_SITE_URL=https://your-domain.com` and the two social image tags become absolute, and the build also adds `og:url` and `link rel="canonical"` for that origin. (The production domain `naabsmurf.ir`, chosen 2027-01-01, is not yet registered/live and is configured in the tracked `.env.production` for the domain-root build; a `/draft/` build must override `VITE_SITE_URL` as shown, or its canonical would wrongly point at `https://naabsmurf.ir/draft/`.) `robots.txt` and `.htaccess` ship in the archive root; upload both. A build made with `VITE_SITE_URL` additionally emits a root-only `sitemap.xml` (only the app root under that origin+base) — upload it too and submit its URL to search consoles; without an origin no sitemap is emitted. The image itself is a 1200×630 capture of the current landing page, not a mockup.

There should be no `.map` files in the uploaded build unless you deliberately enable source maps. There are no secrets in `dist/`.

## 2. Choose a URL and folder

Recommended: a clean subdirectory with a trailing slash.

| Public URL | cPanel folder |
|---|---|
| `https://example.com/draft-lab/` | `public_html/draft-lab/` |
| `https://example.com/tools/draft/` | `public_html/tools/draft/` |

Do **not** put the app inside `wp-admin`, `wp-includes` or a WordPress plugin directory. A sibling directory is simplest and cannot affect WordPress. If you must use `wp-content/uploads/draft/`, note that uploads are sometimes cleaned by plugins; a dedicated folder is safer.

Access the site at the **trailing-slash URL**. At `https://example.com/draft-lab`, Apache normally redirects to `/draft-lab/`. If it does not, publish the trailing-slash link explicitly, and remember that the built base path (`/draft/` by default) has to match the folder you actually used — otherwise every asset 404s.

## 3. Upload

### File Manager

1. Zip the **contents** of `dist/` (not the `dist` folder itself), so `index.html` is at the zip root.
2. In cPanel → File Manager, open the target folder (for example `public_html/draft-lab`).
3. Upload the zip and extract it there.
4. Delete the zip from the web root.
5. Confirm `index.html`, `.htaccess`, `assets/`, `heroes/` (including `heroes/icons/`), `abilities/`, `favicon.svg`, `favicon.ico`, `icon-192.png`, `icon-512.png`, `og-cover.png`, `robots.txt`, `site.webmanifest` — and `sitemap.xml` when the build emitted one — are directly in the target folder. A missing `icon-192.png` shows up as `GET /draft/icon-192.png` 404 (apple-touch-icon), even though the app boots.

### FTP/SFTP

Upload the contents of `dist/` with the same structure. Use binary mode for images and fonts.

Do **not** upload:

- `node_modules/`
- `src/`, `scripts/`, `data/cache/`
- `.env`, API keys, tokens
- test files
- `dist` as a nested folder (`/draft-lab/dist/index.html` would break the intended URL)

## 4. Permissions and MIME types

Typical shared-host settings:

- Directories: `755`
- Files: `644`
- `index.html`: `644`

Apache usually serves `.js`, `.css`, `.svg`, `.woff2` and `.png` correctly. The build ships a complete `.htaccess` (MIME types, history-routing fallback, security headers, cache rules, and real 404s for missing file-like requests) — always upload it as-is and never recreate it from a snippet in documentation, which would drift. The build rewrites `RewriteBase` to the build base automatically, so do not hand-edit it either. Keep every rule inside the app directory — do not add app rules to the WordPress root `.htaccess`. The host must honour `.htaccess` with at least `AllowOverride` covering `Options` and `Rewrite`; a restrictive value fails the whole directory with a 500.

If the host forces HTTPS or a trailing slash at the parent level, verify the app URL after upload rather than assuming.

## 5. Caching

Hashed JS/CSS/font files can be cached aggressively. `index.html` must not be cached, or users will keep loading an old app shell after a deploy.

The shipped `.htaccess` already implements this: `index.html` revalidates immediately, the webmanifest/metadata cache for an hour, hashed JS/CSS/fonts for a year, and unhashed brand/hero images for a week. Do not add a second cache block of your own — two mechanisms speaking for the same response risk duplicate `Cache-Control` headers.

Route chunks (`LabShell-*`, `MetaPage-*`, `BlitzPage-*`, `data-*`) are loaded lazily per route. If they are missing, the homepage still loads but the lab route will fail; upload the entire `assets/` folder, not just `index-*`.

Enable gzip/brotli in cPanel if available. The JS is the largest asset; compression is material. Check the host's "Optimize Website" or "Compression" tool.

## 6. WordPress menu link

In WordPress:

1. Appearance → Menus.
2. Add a **Custom Link**.
3. URL: `/draft-lab/` (or the full URL).
4. Label: `Draft Lab` or `NaaB Smurf`.
5. Save and test in a private window.

Do not install the app as a WordPress plugin. Do not modify `wp-config.php`, `functions.php` or core files. If a security plugin blocks direct access to the folder, allow the `draft-lab` path for static assets; do not disable the plugin globally.

## 7. Verification checklist

After upload, in a private/incognito window:

- [ ] `https://example.com/draft-lab/` loads with the correct dark styling and fonts.
- [ ] The browser console has no 404s for `assets/*`, `heroes/*` or fonts.
- [ ] Hero portraits appear in the picker (not broken images).
- [ ] Open the Draft Lab; the URL is `/draft-lab/lab` (clean path, no hash), Quick Draft is selected, and a hero can be banned.
- [ ] Refresh on `/draft-lab/lab` — it must reopen the lab, not 404 and not bounce to the homepage.
- [ ] Direct-load and refresh `/draft-lab/meta` and `/draft-lab/blitz` — both must render their pages, not 404.
- [ ] Note: this checklist uses the example folder `draft-lab`; the shipped `build:draft` base is `/draft/`. The folder you upload to must match the base the build was made with (see §1) — do not upload a `/draft/` build into `draft-lab/`.
- [ ] Confirm `LabShell-*.js` and `LabShell-*.css` return 200 in the Network tab when the lab opens (the lazy route must resolve under the subdirectory).
- [ ] Undo and Redo work.
- [ ] Build a quick 5v5 and confirm composition/analysis renders.
- [ ] Click Share, copy the link, open it in a new tab, and confirm the draft restores.
- [ ] Reload the page and confirm the local draft restores.
- [ ] Test at mobile width (board / heroes / analysis tabs).
- [ ] With OS reduced-motion enabled, the hero is static and CTAs remain usable.
- [ ] Check the Network tab: HTML is `text/html`, CSS `text/css`, JS `application/javascript` (or `text/javascript`), fonts `font/woff2`, images `image/png`.
- [ ] Check the footer/data dialog show game version **7.42a**, dataset `naab-2026.12.17`, statistical patch **7.42 rolling**, the 2026-12-17 retrieval date and the non-affiliation notice.
- [ ] Confirm the data dialog states that OpenDota matchups are rolling and not patch-isolated; there should be no claim of a 7.42a-only win rate.

Screenshots or a live check should be recorded; a successful upload alone is not proof that all assets resolve.

## 8. Updating the dataset or app

1. Pull the new source.
2. `npm ci` if dependencies changed.
3. Run the data update if needed (see `docs/architecture/data-pipeline.md`).
4. `npm test && npm run build:draft` (use plain `npm run build` only for a root deployment).
5. Upload the new `dist/` contents over the old files. Keep old hashed assets until you have verified the new `index.html`; open tabs may request them.
6. Purge cPanel/host/CDN cache if one is in use.
7. Hard-refresh and verify the new dataset ID in the data dialog.

Rollback: keep the previous `dist/` zip/timestamped folder. Restoring the previous `index.html` and assets is immediate and requires no database migration.

## 9. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Blank page, 404 on `/assets/...` | Built base (`/draft/`) does not match the upload folder, or uploaded `dist` as a nested folder | Rebuild with `VITE_BASE=/draft-lab/`, ensure `index.html` is at the folder root |
| CSS loads, images 404 | `heroes/` not uploaded or wrong case | Upload `public/heroes` contents; Linux paths are case-sensitive |
| Fonts fail, fallback font | `.woff2` MIME/caching rule | Add the `.htaccess` MIME block; purge cache |
| JS loads as text / blocked | Host MIME mapping or security rule | Set `application/javascript`; allow the path in the security plugin |
| Old version after deploy | `index.html` cached | Add no-cache headers; purge host/CDN cache |
| Deep link 404 (`/draft-lab/lab` on refresh) | Missing or ignored rewrite fallback — history routing needs it | Upload `.htaccess`, enable `AllowOverride`, or point the folder's 404 handler at `index.html` |
| Share link opens home | Link lost the subdirectory path or `?d` | Use the app's own Share button; do not rewrite the URL |
| WordPress 404 inside the app folder | Parent rewrite rules swallowing the folder | Add `Options -MultiViews`, `DirectoryIndex index.html` and the scoped `RewriteBase /draft-lab/` fallback in the app folder |
| Everything works but no data | Uploaded source instead of built `dist` | Upload the built static output only |

## 10. Security notes

- The app has no login, cookies, database or server-side code. There is no session to protect.
- Do not add an API key to a frontend env variable. All data is baked in at build time.
- Do not enable directory listing for `data/cache`; do not upload that folder at all.
- Keep WordPress and its plugins updated separately. The Draft Lab does not need WordPress write access.
- If you add analytics later, update the privacy copy; the current product explicitly says "no analytics".
