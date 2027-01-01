import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// History routing needs an absolute base: with a relative base, `/draft/lab`
// would resolve assets against `/draft/lab/`. The shared-hosting build sets it
// explicitly (`vite build --base=/draft/`, i.e. `npm run build:draft`); local
// dev and a domain-root deploy keep `/`.
//
// Social crawlers want an absolute origin for og:image / twitter:image. The
// chosen production domain is naabsmurf.ir (not yet registered or live;
// registration and deploy are pending), supplied for production builds by
// the tracked .env.production. Without an origin (dev, or an explicit empty
// VITE_SITE_URL override for a subdirectory build) those tags stay
// base-relative, which is correct for every route in both deployments.
function normalizeSiteOrigin(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new Error('VITE_SITE_URL is not a valid absolute URL (value not echoed; it may contain credentials).');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`VITE_SITE_URL must use http(s), got protocol ${url.protocol}`);
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error('VITE_SITE_URL must be a bare origin without credentials, query, or fragment.');
  }
  if (url.pathname !== '' && url.pathname !== '/') {
    throw new Error('VITE_SITE_URL must be a bare origin without a path.');
  }
  if (url.protocol === 'http:') {
    console.warn(
      '[naab-smurf] VITE_SITE_URL uses http:; production canonical/OG URLs should use an https origin.',
    );
  }
  return url.origin;
}

function absoluteSocialImages(siteOrigin: string): Plugin {
  let base = '/';
  return {
    name: 'naab-smurf-social-images',
    configResolved(config) {
      base = config.base;
      if (config.command === 'build' && !siteOrigin) {
        // Loud but non-failing: local/CI builds legitimately run without an
        // origin, but a release artifact shipped this way gets relative
        // og:image URLs that social crawlers cannot resolve.
        console.warn(
          '[naab-smurf] VITE_SITE_URL is not set: og:image/twitter:image stay base-relative ' +
            'and no og:url/canonical is emitted. Set VITE_SITE_URL=https://<production-origin> for release builds.',
        );
      }
    },
    transformIndexHtml: {
      order: 'post',
      handler(html: string) {
        // A base without its trailing slash (`--base=/draft`) makes Vite
        // substitute %BASE_URL% as `/draft`, producing `/draftog-cover.png`
        // style URLs that 404 in production while the build stays green.
        // Assert the three %BASE_URL% references resolved under the base.
        for (const asset of ['og-cover.png', 'favicon.svg', 'site.webmanifest']) {
          if (!html.includes(`${base}${asset}`)) {
            throw new Error(
              `naab-smurf-social-images: index.html does not reference ${base}${asset}; ` +
                'the build base is probably missing its trailing slash (use --base=/draft/, not --base=/draft).',
            );
          }
        }
        if (!siteOrigin) return html;
        let imageReplacements = 0;
        const withImages = html.replace(
          /(<meta (?:property|name)="(?:og:image|twitter:image)" content=")([^"]*)(")/g,
          (_match, open: string, value: string, close: string) => {
            imageReplacements += 1;
            return `${open}${/^https?:\/\//i.test(value) ? value : `${siteOrigin}${value}`}${close}`;
          },
        );
        if (imageReplacements !== 2 || !withImages.includes('</head>')) {
          throw new Error(
            `naab-smurf-social-images: expected exactly 2 og:image/twitter:image metas and a </head> anchor in index.html, found ${imageReplacements} image metas; refusing to ship relative social URLs.`,
          );
        }
        // The canonical URL is the app root: /lab is a client route of the same
        // document, so it must not compete with the homepage as a canonical.
        const root = `${siteOrigin}${base}`;
        // JSON-LD gets the same absolute url/image; without an origin the
        // fields are omitted entirely rather than guessed.
        let ldReplacements = 0;
        const withLd = withImages.replace(/"@type":\s*"WebApplication",/, (match) => {
          ldReplacements += 1;
          return `${match}\n        "url": "${root}",\n        "image": "${siteOrigin}${base}og-cover.png",`;
        });
        if (ldReplacements !== 1) {
          throw new Error(
            'naab-smurf-social-images: JSON-LD "@type": "WebApplication" anchor not found exactly once in index.html; refusing to ship structured data without url/image.',
          );
        }
        const head =
          `    <meta property="og:url" content="${root}" />\n` +
          `    <link rel="canonical" href="${root}" />\n` +
          '  </head>';
        return withLd.replace('</head>', () => head);
      },
    },
  };
}

// Defense-in-depth copy of the .htaccess CSP for hosts that ignore .htaccess.
// Build-only: a source-level meta CSP would break Vite dev/HMR. frame-ancestors
// is intentionally absent (browsers ignore it in meta tags); the .htaccess
// header remains authoritative for framing.
const META_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; " +
  "style-src-elem 'self'; font-src 'self'; img-src 'self'; manifest-src 'self'; connect-src 'self'; " +
  "worker-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";

function buildOnlyMetaCsp(): Plugin {
  return {
    name: 'naab-smurf-meta-csp',
    apply: 'build',
    transformIndexHtml: {
      order: 'pre',
      handler(html: string) {
        if (!/<meta name="theme-color"[^>]*>/.test(html)) {
          throw new Error(
            'naab-smurf-meta-csp: theme-color meta anchor not found in index.html; refusing to ship without the meta CSP.',
          );
        }
        return html.replace(
          /<meta name="theme-color"[^>]*>/,
          (match) => `${match}\n    <meta http-equiv="Content-Security-Policy" content="${META_CSP}" />`,
        );
      },
    },
  };
}

// `public/.htaccess` is written for the shared-hosting case (RewriteBase
// /draft/). A domain-root build would inherit that and rewrite into the wrong
// directory, so the copied file is re-pointed at the base the build actually
// used — `/` for a root deploy, `/draft/` for the subdirectory deploy.
// Release builds must use an explicit root-or-subdirectory path starting and ending with `/`.
function assertSafeBase(base: string, source: string): void {
  // Dot-leading segments (/.hidden/) pass a naive charset check but the
  // shipped .htaccess 404s every dot-segment, and a base of /assets/
  // collides with its missing-asset rule: both would build green and
  // deploy broken, which is what this assertion exists to prevent.
  if (
    !/^\/(?:[A-Za-z0-9_~-][A-Za-z0-9._~-]*\/)*$/.test(base) ||
    base.split('/').some((seg) => seg === 'assets')
  ) {
    throw new Error(`${source} must be an absolute base with a trailing slash (e.g. /draft/): ${base}`);
  }
}

function htaccessBase(): Plugin {
  let publicDir = resolve('public');
  let base = '/';
  return {
    name: 'naab-smurf-htaccess-base',
    apply: 'build',
    configResolved(config) {
      assertSafeBase(config.base, 'Build base');
      publicDir = config.publicDir;
      base = config.base;
    },
    // Emitted as a bundle asset (overwriting the verbatim public/ copy)
    // rather than patched on disk in closeBundle: the public-dir copy is
    // not guaranteed complete when closeBundle runs.
    async generateBundle() {
      const file = resolve(publicDir, '.htaccess');
      // A build without .htaccess ships broken deep links silently; fail the
      // build instead so the missing SPA fallback is never deployed.
      const source = await readFile(file, 'utf8').catch(() => {
        throw new Error(
          `Expected ${file} (public/.htaccess). Refusing to ship without the SPA fallback.`,
        );
      });
      const matches = source.match(/^\s*RewriteBase\s+.*$/gm) ?? [];
      if (matches.length !== 1) {
        throw new Error(
          `Expected exactly one RewriteBase line in public/.htaccess, found ${matches.length}; refusing to ship a possibly mis-scoped SPA fallback.`,
        );
      }
      const next = source.replace(/^(\s*RewriteBase\s+).*$/m, (_match, prefix: string) => `${prefix}${base}`);
      if (!next.includes(`RewriteBase ${base}`)) {
        throw new Error('RewriteBase rewrite did not take effect; refusing to ship.');
      }
      this.emitFile({ type: 'asset', fileName: '.htaccess', source: next });
    },
  };
}

// Sitemap for release builds with a configured origin. Without an origin
// there is no valid absolute URL to list, so no file is emitted. With one,
// the copied robots.txt also gains the matching `Sitemap:` line so the two
// can never disagree about the origin or base. Root-only by decision: the
// canonical URL is the app root and /lab, /meta, /blitz are client routes
// of the same document, so the sitemap lists only that root instead of
// asking crawlers to index routes whose canonical points back to it.
function sitemapXml(siteOrigin: string): Plugin {
  let publicDir = resolve('public');
  let base = '/';
  return {
    name: 'naab-smurf-sitemap',
    apply: 'build',
    configResolved(config) {
      publicDir = config.publicDir;
      base = config.base;
    },
    // Both files are emitted as bundle assets (robots.txt overwrites the
    // verbatim public/ copy) rather than written in closeBundle, where the
    // public-dir copy is not guaranteed complete yet.
    async generateBundle() {
      if (!siteOrigin) return;
      const urls = [`${siteOrigin}${base}`];
      const xml =
        `<?xml version="1.0" encoding="UTF-8"?>\n` +
        `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
        urls.map((url) => `  <url><loc>${url}</loc></url>`).join('\n') +
        `\n</urlset>\n`;
      this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: xml });
      const robotsFile = resolve(publicDir, 'robots.txt');
      const robots = await readFile(robotsFile, 'utf8').catch(() => {
        throw new Error(
          `Expected ${robotsFile} (public/robots.txt). Refusing to ship a sitemap robots.txt cannot point at.`,
        );
      });
      const sitemapLine = `Sitemap: ${siteOrigin}${base}sitemap.xml`;
      // Replace any pre-existing Sitemap: line (a stale origin must not
      // survive beside the generated one) instead of appending a second.
      const kept = robots
        .split(/\r?\n/)
        .filter((line) => !/^\s*Sitemap:/i.test(line))
        .join('\n')
        .replace(/\n+$/, '');
      const next = `${kept}${kept === '' ? '' : '\n'}${sitemapLine}\n`;
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: next });
    },
  };
}

// Function form so VITE_* values from `.env` files are actually visible:
// Vite runs loadEnv() only after this config file executes, so top-level
// `process.env.VITE_SITE_URL` reads would silently miss file-based config.
// Shell/CI environment variables win over file values.
export default defineConfig(({ mode }) => {
  const fromFiles = loadEnv(mode, process.cwd(), 'VITE_');
  const env: Record<string, string> = { ...fromFiles };
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('VITE_') && value !== undefined) env[key] = value;
  }
  const siteOrigin = normalizeSiteOrigin(env.VITE_SITE_URL ?? '');
  const base = env.VITE_BASE || '/';
  assertSafeBase(base, 'VITE_BASE');
  return {
  base,
  plugins: [react(), absoluteSocialImages(siteOrigin), buildOnlyMetaCsp(), htaccessBase(), sitemapXml(siteOrigin)],
  build: {
    sourcemap: false,
    target: 'es2020',
    cssCodeSplit: true,
    // Never inline assets as data: URLs — the CSP allows no data: sources,
    // so an inlined font/image would be blocked at runtime.
    assetsInlineLimit: 0,
    rollupOptions: {
      output: {
        manualChunks(id) {
          const normalized = id.replace(/\\/g, '/');
          if (normalized.includes('/node_modules/react/') || normalized.includes('/node_modules/react-dom/') || normalized.includes('/node_modules/scheduler/')) {
            return 'vendor-react';
          }
          if (normalized.includes('/src/data/generated/matchups.json')) {
            return 'data-matchups';
          }
          if (normalized.includes('/src/data/generated/abilities.json') || normalized.includes('/src/data/abilities.ts')) {
            return 'data-abilities';
          }
          if (
            normalized.includes('/src/data/generated/heroes.json') ||
            normalized.includes('/src/data/generated/meta.json') ||
            normalized.includes('/src/data/heroProfiles.ts')
          ) {
            return 'data-roster';
          }
          return undefined;
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test/setup.ts',
    css: false,
    // Scratch copies and measurement harnesses live in .tmp; they are not tests.
    exclude: ['**/node_modules/**', '**/dist/**', '**/.tmp/**'],
  },
  };
});
