# Deploying NaaB Smurf on shared hosting (DirectAdmin / cPanel)

This is the handover guide for putting the Draft Lab on a normal shared hosting account: no SSH, no Node.js, no build tools on the server. You build on your own computer, then upload a folder of static files.

If you are placing the app beside an existing WordPress install, the longer WordPress-specific notes are in [cpanel-deployment.md](deployment/cpanel-deployment.md). This document is the practical checklist.

---

## 1. What the production artifact is

A build produces a single static folder:

```text
dist/
  index.html                 the app shell (one page, history routing: / and /lab)
  .htaccess                  Apache: default document, SPA fallback, shell caching
  favicon.svg
  og-cover.png               1200×630 social preview image
  favicon.ico
  icon-192.png / icon-512.png / site.webmanifest / robots.txt
  assets/
    index-<hash>.js           homepage bundle
    index-<hash>.css          homepage styles
    LabShell-<hash>.js/css    Draft Lab, lazy-loaded on /lab
    MetaPage-<hash>.js        Meta Snapshot, lazy-loaded on /meta
    BlitzPage-<hash>.js       Draft Blitz, lazy-loaded on /blitz
    data-*.js                 roster/matchup/ability data chunks
    inter-latin-<hash>.woff2
    space-grotesk-latin-<hash>.woff2
  heroes/                    128 portraits (typically 256×144 PNG)
  heroes/icons/              128 icons (typically 32×32 PNG)
  abilities/                 ability icons referenced by the dataset
  sitemap.xml                root-only; emitted when VITE_SITE_URL is set (production build: yes, see below)
```

That is several hundred files, most of them the uncompressed Steam CDN hero and ability PNGs. There is no PHP, Node.js, database, Docker container, cron job or background process. Apache only has to serve files.

Three facts drive every instruction below:

1. **There are two builds, and the base path is part of the build.** `npm run build` emits absolute `/assets/…` URLs and expects the domain root (`/`, `/lab`). `npm run build:draft` emits `/draft/assets/…` and expects `https://example.com/draft/` (`/draft/`, `/draft/lab`). `vite.config.ts` reads `VITE_BASE` and defaults to `/`; the router derives its base from `import.meta.env.BASE_URL`, so route matching and asset URLs always agree.
2. **Absolute asset URLs are deliberate.** With relative URLs a refresh on `/draft/lab` resolves `./assets/…` against `/draft/lab/`, which is a 404 and a blank page. Never reintroduce `base: './'`.
3. **Routing is history-based.** `/lab` and `/draft/lab` are real paths the browser asks the server for, so the server must answer a deep link with `index.html`. The shipped `.htaccess` does that, scoped to the app directory.

---

## 2. Build on your own computer

Node.js `^22.22.2 || ^24.15.0 || >=26.0.0` (enforced by `engines` in `package.json`) and npm are required **locally only**.

```bash
npm ci
npm run lint
npm test
npm run build:draft   # for https://example.com/draft/
# npm run build       # instead, for a dedicated domain root
```

Both scripts run `tsc --noEmit` first, then Vite. Do not upload a `dist/` from a failed or interrupted build. The expected `/draft/` output contains the shell plus split chunks — `index-<hash>.js/css` (home), `vendor-react-<hash>.js`, lazy `LabShell`/`MetaPage`/`BlitzPage`/`DataNotes` chunks, `analysis-<hash>.js` and the `data-matchups` / `data-roster` / `data-abilities` data chunks. Exact sizes and hashes move between builds (none are pinned here); the chunk names are the stable part. If you see one giant `index` bundle instead of that split, you are on an old checkout.

The final `dist/` is the only thing you upload. Never upload `src/`, `scripts/`, `data/`, `node_modules/`, `docs/`, `.tmp/` or any `.env` file.

**Social preview URLs and the production domain.** `index.html` resolves the favicon, `og:image` and `twitter:image` through `%BASE_URL%`, so the shell requests `/draft/favicon.svg` and `/draft/og-cover.png` from any route — including a refresh on `/draft/lab`. The production domain `naabsmurf.ir` was chosen on 2027-01-01 but is **not yet registered and not live**; registration and deployment are pending. The tracked `.env.production` sets `VITE_SITE_URL=https://naabsmurf.ir`, so the domain-root production build needs no extra flag:

```bash
npm run build   # canonical/og:url = https://naabsmurf.ir/, root-only sitemap.xml
```

The two social image tags become absolute (`https://naabsmurf.ir/og-cover.png`), `og:url` and the canonical link point at `https://naabsmurf.ir/`, JSON-LD gains absolute `url`/`image`, a root-only `sitemap.xml` (only `https://naabsmurf.ir/`; `/lab`, `/meta`, `/blitz` are client routes of the same document) is emitted, and `robots.txt` gains its `Sitemap:` line. A subdirectory build must override the origin — `VITE_SITE_URL=https://your-domain.com npm run build:draft`, or an empty `VITE_SITE_URL=` for no absolute URLs — otherwise `.env.production` would make its canonical wrongly point at `https://naabsmurf.ir/draft/`. Without an origin none of those absolute URLs can be formed, so no sitemap is emitted and none is invented.

> Note: the two builds overwrite the same `dist/`. If you switch between them, rebuild — do not upload a root build into `/draft/` or the reverse.

---

## 3. Upload the *contents* of `dist/`, not the folder

This is the most common mistake.

| Correct | Wrong |
|---|---|
| `public_html/draft/index.html` | `public_html/draft/dist/index.html` |

If `index.html` ends up one level too deep, only `…/draft/dist/` would work and your intended URL serves a directory listing or 404.

Ways to upload:

- **cPanel File Manager:** open `dist/`, select *all files and folders inside it*, compress to a zip, upload the zip into the target folder, extract, then delete the zip.
- **DirectAdmin File Manager:** same flow; the target is usually `domains/example.com/public_html/` (older accounts: `public_html/`).
- **FTP/SFTP:** copy the contents in binary mode. Turn on *show hidden files* so `.htaccess` is transferred too. Many clients skip dotfiles silently, which is why the zip route is safer.

Root of the upload must look exactly like this:

```text
.htaccess
index.html
favicon.svg
favicon.ico
icon-192.png
icon-512.png
og-cover.png
robots.txt
site.webmanifest
assets/
heroes/
heroes/icons/
abilities/
sitemap.xml          (root-only; in VITE_SITE_URL builds, incl. the production build)
```

Every root file matters: browsers request `icon-192.png` (apple-touch-icon) and `site.webmanifest` directly, so a partial upload that ships only `assets/` + `index.html` leaves `GET /draft/icon-192.png` at 404 even though the app itself boots. Upload the full `dist/` contents every time; `npm run test:browser` verifies these root assets resolve in the build before you zip it.

Permissions on shared hosting: folders `755`, files `644`, `index.html` `644`.

---

## 4. Deploy to a domain root

1. Build with `npm run build` (base `/`).
2. Upload the contents of `dist/` to `public_html/`.
3. Open `https://example.com/` and `https://example.com/lab`.

Only use the domain root if the domain is dedicated to the app. If WordPress or another site already owns `public_html`, use a subdirectory instead — mixing the app into a live site root means every deploy risks overwriting someone else's `index.html`.

`vite.config.ts` automatically rewrites `RewriteBase` in the generated `.htaccess` to `/` for `npm run build` and to `/draft/` for `npm run build:draft` (and matching `VITE_BASE` for custom subdirectories). Keep the two `RewriteCond` lines plus `RewriteRule . index.html [L]` intact.

---

## 5. Deploy to a subdirectory such as `/draft/`

1. Build with `npm run build:draft` (base `/draft/`).
2. Upload the contents of `dist/` to `public_html/draft/`.
3. Open `https://example.com/draft/` — **with the trailing slash**.

Result:

```text
public_html/draft/index.html
public_html/draft/.htaccess
public_html/draft/assets/…
public_html/draft/heroes/…
```

The build requests `/draft/assets/…`, and the router matches `/draft/` and `/draft/lab`. This is the intended deployment for NaaB Smurf and the one that was smoke-tested locally.

Rules for subdirectories:

- **Always link to the trailing-slash URL.** Apache's `mod_dir` normally redirects `/draft` → `/draft/` (verified locally: `301`, query string preserved). Publish `/draft/` everywhere: menu links, README, social posts.
- **Link the lab as `/draft/lab`**, not `/draft/#/lab`. Old `#/lab` links still work — the app redirects them to `/draft/lab` and keeps the share payload — but new links should use the clean path.
- **Keep the app in a sibling folder**, not inside `wp-admin`, `wp-includes` or a plugin directory. Avoid `wp-content/uploads/` if an upload cleaner is active.

### Changing the base path

Do not hand-edit `vite.config.ts`. Use the environment variable or the script:

```bash
npm run build:draft                 # --base=/draft/
VITE_BASE=/some/folder/ npm run build   # any other subdirectory
```

Deploying elsewhere: build with the matching `VITE_BASE` — the build rewrites `RewriteBase` in the shipped `.htaccess` to that base automatically. Do not hand-edit the generated `.htaccess`.

---

## 6. `.htaccess` and clean routes

**Required for deep links.** The app is a single page with history routing, so `/draft/lab` must return the shell. The build ships `public/.htaccess` (copied into `dist/`):

```apache
DirectoryIndex index.html

<IfModule mod_negotiation.c>
  Options -MultiViews
</IfModule>

<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteBase /draft/

  # Real files and directories win: /assets/*.js, /heroes/*.png, /favicon.svg.
  RewriteCond %{REQUEST_FILENAME} -f [OR]
  RewriteCond %{REQUEST_FILENAME} -d
  RewriteRule ^ - [L]

  # Everything else is a client route; hand it to the app shell.
  RewriteRule ^index\.html$ - [L]
  RewriteRule . index.html [L]
</IfModule>

<IfModule mod_headers.c>
  <FilesMatch "index\.html$">
    Header set Cache-Control "no-cache, must-revalidate"
  </FilesMatch>
</IfModule>
```

The snippet above is abbreviated: the shipped file also sets the security headers (CSP, `nosniff`, framing, HSTS on HTTPS) and returns real `404`s for missing file-like requests instead of the HTML shell. Always upload the shipped `.htaccess` as-is; never recreate it from this snippet. The host must honour `.htaccess` with at least `AllowOverride` covering `Options` and `Rewrite` (a restrictive `AllowOverride` makes the whole directory fail with a 500, not just the deep links). The host should also set `TraceEnable Off` at server/vhost level: Apache answers `TRACE` before per-directory rules run, so `.htaccess` cannot refuse it.

What each part is for:

- **`RewriteBase /draft/`** keeps every rule inside the app directory. It is the reason the WordPress site above it is untouched: a rule here cannot rewrite `/`, `/about` or `/wp-admin`.
- **File/directory passthrough** prevents the fallback from swallowing real assets. If this were missing, `index.html` would be returned with a JS MIME type and the app would not boot.
- **`Options -MultiViews`** stops content negotiation from rewriting extensionless paths before mod_rewrite sees them, which breaks the fallback on some shared hosts.
- **The shell header** stops browsers and CDNs caching `index.html`. Every deploy renames the hashed files, so a cached shell keeps requesting a deleted `index-OLD.js` and shows a blank page. Hashed files themselves can be cached forever.

If the host ignores `.htaccess` (`AllowOverride None`, an Nginx-only stack, or a proxy in front of Apache), the app still loads at `/draft/` and in-app navigation works, but **a refresh on `/draft/lab` returns the host's 404**. Fix it with the panel's rewrite/fallback setting, by asking support to enable `.htaccess`, or by pointing the directory's error document at `index.html`.

Uploading `.htaccess` through a File Manager: enable *Show Hidden Files*. Apache denies direct HTTP access to `.ht*` files by default, so it will not be downloadable.

---

## 7. Verify after uploading

Open the site in a private/incognito window (so your local cache is not in play) and check:

- [ ] `https://example.com/draft/` shows the dark homepage, the ember Dota emblem and the correct fonts (not a serif fallback).
- [ ] `https://example.com/draft/lab` loads the Draft Lab directly, with **Quick Draft** selected.
- [ ] **Refresh** on `https://example.com/draft/lab` — it must still render the lab, not a 404 and not the homepage.
- [ ] Direct-load and refresh `https://example.com/draft/meta` and `https://example.com/draft/blitz` — both must render their pages, not 404.
- [ ] DevTools → Network, filter `404`: nothing. Reload with cache disabled. Requests must start with `/draft/assets/…`.
- [ ] Filter `LabShell`: `LabShell-<hash>.js` and `LabShell-<hash>.css` return **200** after opening the Draft Lab (they are lazy-loaded, so they appear only then).
- [ ] A hero portrait loads (for example `/draft/heroes/antimage.png` → `200 image/png`) and icons appear in the picker.
- [ ] **Share** a draft: the generated link is `https://example.com/draft/lab?d=…`; opening it in a private window restores the draft.
- [ ] An old link such as `https://example.com/draft/#/lab` redirects to `/draft/lab` and still restores a payload if one was included.
- [ ] Browser Back/Forward moves between `/draft/` and `/draft/lab` without a reload error.

---

## 8. Updating the live site without breaking it

Hashed assets make updates safe if you upload in the right order:

1. Upload the new `assets/` folder (new hashed filenames, no overwrite of anything a user is still loading).
2. Upload `heroes/`, `heroes/icons/` and `abilities/` if the data changed, plus any changed root files (`favicon.*`, `icon-*.png`, `og-cover.png`, `robots.txt`, `site.webmanifest`, and `sitemap.xml` when present).
3. Upload the new `index.html` **last**. Until it lands, visitors keep using the previous shell and previous assets, which are both still present.
4. Upload `.htaccess` if it changed (rare).

After a day or two, delete the previous generation's hashed files if you want a tidy folder. Keeping exactly one previous generation is a good default.

**Rollback:** keep a zip of the previous `dist/`. Restoring it is instant — no database migration, no server restart. This is the main operational advantage of a static build; use it.

---

## 9. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Blank page, console shows 404 for `/draft/lab/assets/…` | A relative-base build (`base: './'`) or a root build uploaded into `/draft/` | Rebuild with `npm run build:draft` and re-upload |
| 404 for `/assets/…` under `/draft/` | The opposite: a `/draft/` build uploaded to the domain root | Rebuild with `npm run build`, or deploy under `/draft/` |
| Studio-looking unstyled page | CSS 404, or the shell was served for a `.css` request (missing file passthrough) | Check the Network tab path; confirm `.htaccess` is present and mod_rewrite is on |
| `/draft/lab` works in-app but 404s on refresh | No rewrite fallback (`.htaccess` missing, ignored, or Nginx) | Upload `.htaccess`, enable `AllowOverride`, or set the 404 handler to `index.html` |
| `/draft/` shows the host's default page | Uploaded the `dist` folder itself, or a stray `index.php` in the directory | Move `index.html` to the folder root; remove the other index file |
| Old shell after a deploy | `index.html` cached by the browser or a CDN | Purge the CDN cache; confirm the `no-cache` header block is active |
| Share link opens but the draft is empty | Payload truncated by a chat client or link shortener | Send the full link; it is base64url and length-sensitive |
| Lab opens in Captains Mode unexpectedly | The link itself encodes Captains Mode | That is intended: an explicit shared mode wins over the Quick Draft default |
| Blank page under local `php -S localhost:8000` inside `dist/`, log shows 404 for `/draft/assets/…` or `/draft/icon-192.png` | PHP's built-in server ignores `.htaccess`, and a `/draft/` build addresses assets absolutely under `/draft/` while the docroot is `dist/` itself | Serve with the bundled router: `php -S localhost:8000 -t dist scripts/php-router.php`, then open `http://localhost:8000/draft/` (never needed in production — Apache uses the shipped `.htaccess`) |

Diagnostic order: open DevTools → Network, reload with *Disable cache*, and read the **exact request URL** of the first failure. If it starts with the domain root but should start with `/draft/`, it is a base-path problem. If it 404s with the right path, the file was not uploaded. If the HTML is right but the page is blank, read the console for a module MIME error — that is the missing file passthrough.

---

## 10. Known deployment limitations

- `.htaccess` is Apache-only. Nginx, Caddy or a managed static host needs the equivalent `try_files … /index.html` fallback for `/lab`, `/meta` and `/blitz`.
- No real DirectAdmin/cPanel host was used during development; the rewrite rules were verified against a local server that applies the same fallback logic, not against a live panel.
- The production domain `naabsmurf.ir` is chosen (2027-01-01) and configured in the tracked `.env.production`, but it is not yet registered and the site is not live; registration and deployment are pending. Until then the absolute canonical/OG URLs in a production build point at a domain that does not resolve yet. HSTS in `public/.htaccess` is `max-age=31536000; includeSubDomains` with `env=HTTPS` and deliberately no `preload` (org policy, 2027-01-01); deploy it only after an HTTPS audit of every subdomain, since it then applies host-wide.
- `robots.txt` shipped inside `/draft/` is only honoured on a domain-root deployment: per RFC 9309 crawlers fetch `/robots.txt` at the domain root, which belongs to the surrounding site (e.g. WordPress). Coordinate any root robots/sitemap policy with that site's owner. A root-only `sitemap.xml` (only the app root under origin+base) is emitted by builds made with `VITE_SITE_URL`, including the production build via `.env.production`; on a domain-root deploy its `robots.txt` `Sitemap:` line points crawlers at it, while inside `/draft/` submit that URL to search consoles explicitly, since the root `robots.txt` belongs to the surrounding site.
- Social links and the NaaB Tech URL in `src/config/site.ts` point to live NaaB Tech channels, while any unset channel automatically renders as a disabled "Soon" control.
