# cPanel / WordPress subdirectory deployment

> Practical handover version, including DirectAdmin, root vs. `/draft/` behaviour, update and rollback: [deployment-shared-hosting.md](../deployment-shared-hosting.md). This page keeps the WordPress-specific detail.

The production artifact is a static `dist/` folder. It needs no Node.js process, no database, no PHP, no Docker and no API proxy. It can be uploaded beside an existing WordPress installation without modifying WordPress core, themes or plugins.

## 1. Build locally

Requirements: Node.js 20+ and npm.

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

`vite.config.ts` uses `process.env.VITE_BASE || '/'`, and `src/lib/router.ts` derives its base from `import.meta.env.BASE_URL`, so asset URLs and route matching always agree. Asset requests are **absolute** (`/draft/assets/…`), which is deliberate: relative URLs break on a refresh at `/draft/lab`, because the browser would resolve them against `/draft/lab/`.

The folder name in the build and the folder you upload to must match. A `/draft/` build uploaded to `/draft-lab/` loads neither its assets nor its routes.

Output:

```text
dist/
  index.html
  assets/index-<hash>.js
  assets/index-<hash>.css
  assets/LabPage-<hash>.js
  assets/LabPage-<hash>.css
  assets/inter-latin-<hash>.woff2
  assets/space-grotesk-latin-<hash>.woff2
  heroes/*.png
  heroes/icons/*.png
  favicon.svg
  og-cover.png          (1200x630 social preview card)
```

`index.html` references `og-cover.png` and `favicon.svg` through `%BASE_URL%`, so the built HTML asks for `/draft/og-cover.png` and `/draft/favicon.svg` from every route (a relative `./og-cover.png` would break on `/draft/lab`). Upload `og-cover.png` beside `index.html`. Those are paths, not full URLs: build with `VITE_SITE_URL=https://your-domain.com` and the two social image tags become absolute, and the build also adds `og:url` and `link rel="canonical"` for that origin. `robots.txt` and `.htaccess` ship in the archive root; upload both. The image itself is a 1200×630 capture of the current landing page, not a mockup.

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
5. Confirm `index.html`, `assets/`, `heroes/` and `favicon.svg` are directly in the target folder.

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

Apache usually serves `.js`, `.css`, `.svg`, `.woff2` and `.png` correctly. If a host serves `.woff2` as `application/octet-stream` or refuses `.js` as `text/plain`, add a small `.htaccess` in the app folder:

```apache
# MIME types for the static Draft Lab
AddType application/javascript .js
AddType text/css .css
AddType image/svg+xml .svg
AddType font/woff2 .woff2
AddType image/png .png

DirectoryIndex index.html

# Clean history routes: /draft/lab must return the app shell.
<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteBase /draft/
  RewriteCond %{REQUEST_FILENAME} -f [OR]
  RewriteCond %{REQUEST_FILENAME} -d
  RewriteRule ^ - [L]
  RewriteRule . index.html [L]
</IfModule>
```

The app uses **history routing** (`/draft/`, `/draft/lab`), so the rewrite block is required: it returns `index.html` for client routes while letting real files (`assets/`, `heroes/`) through. The build already ships this file as `.htaccess`; edit it only if you changed the folder, and adjust `RewriteBase` to match. Keep every rule inside the app directory — do not add app rules to the WordPress root `.htaccess`.

If the host forces HTTPS or a trailing slash at the parent level, verify the app URL after upload rather than assuming.

## 5. Caching

Hashed JS/CSS/font files can be cached aggressively. `index.html` must not be cached, or users will keep loading an old app shell after a deploy.

Inside the app folder, a conservative `.htaccess`:

```apache
<IfModule mod_headers.c>
  <FilesMatch "index\.html$">
    Header set Cache-Control "no-cache, no-store, must-revalidate"
    Header set Pragma "no-cache"
    Header set Expires "0"
  </FilesMatch>

  <FilesMatch "\.(js|css|woff2)$">
    Header set Cache-Control "public, max-age=31536000, immutable"
  </FilesMatch>

  <FilesMatch "\.(png|svg)$">
    Header set Cache-Control "public, max-age=604800"
  </FilesMatch>
</IfModule>
```

Hashed JS/CSS can use one year because a new build changes the filename. Hero images have stable names, so use a shorter cache (e.g. one week) or purge the host cache after a dataset refresh. `index.html` must revalidate.

The build now emits two JS chunks and two CSS files. `LabPage-*.js` and `LabPage-*.css` are loaded only when the user opens the Draft Lab. If they are missing, the homepage still loads but the lab route will fail; upload the entire `assets/` folder, not just `index-*`.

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
- [ ] Confirm `LabPage-*.js` and `LabPage-*.css` return 200 in the Network tab when the lab opens (the lazy route must resolve under the subdirectory).
- [ ] Undo and Redo work.
- [ ] Build a quick 5v5 and confirm composition/analysis renders.
- [ ] Click Share, copy the link, open it in a new tab, and confirm the draft restores.
- [ ] Reload the page and confirm the local draft restores.
- [ ] Test at mobile width (board / heroes / analysis tabs).
- [ ] With OS reduced-motion enabled, the hero is static and CTAs remain usable.
- [ ] Check the Network tab: HTML is `text/html`, CSS `text/css`, JS `application/javascript` (or `text/javascript`), fonts `font/woff2`, images `image/png`.
- [ ] Check the footer/data dialog show game version **7.42a**, dataset `naab-2026.11.23`, statistical patch **7.42 rolling**, the 2026-11-23 retrieval date and the non-affiliation notice.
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
