# Changelog

All notable changes to NaaB Smurf are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and the version in [`package.json`](./package.json) follows
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Production domain chosen: `naabsmurf.ir` (2027-01-01), not yet registered
  and not live — registration and deployment are pending. The tracked
  `.env.production` sets `VITE_SITE_URL=https://naabsmurf.ir` for the
  domain-root production build (canonical/`og:url`, absolute social images,
  JSON-LD `url`/`image`, root-only `sitemap.xml`, robots `Sitemap:` line).

### Changed

- HSTS strengthened to `max-age=31536000; includeSubDomains` (HTTPS only,
  deliberately no `preload`) in `public/.htaccess` and the local
  `scripts/php-router.php` mirror, pinned by `src/config/site.test.ts`.
  Deploy only after an HTTPS audit of every subdomain.

- `sitemap.xml` is now root-only (only the app root): `/lab`, `/meta` and
  `/blitz` are client routes of the same document whose canonical is the
  root, so they are no longer listed as separate sitemap URLs.

- Org consistency: NaaB Tech brand logo in README, `.editorconfig`, package
  author/repository/bugs metadata, and this changelog. No runtime or
  dataset change; the version stays 1.0.0 until a release is cut.
