import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// History routing needs an absolute base: with a relative base, `/draft/lab`
// would resolve assets against `/draft/lab/`. The shared-hosting build sets it
// explicitly (`vite build --base=/draft/`, i.e. `npm run build:draft`); local
// dev and a domain-root deploy keep `/`.
//
// Social crawlers want an absolute origin for og:image / twitter:image. The
// build cannot guess the production host, so those tags stay base-relative
// (correct for every route in both deployments) until the origin is supplied:
//   VITE_SITE_URL=https://example.com npm run build:draft
const siteOrigin = (process.env.VITE_SITE_URL ?? '').trim().replace(/\/+$/, '');

function absoluteSocialImages(): Plugin {
  let base = '/';
  return {
    name: 'naab-smurf-social-images',
    configResolved(config) {
      base = config.base;
    },
    transformIndexHtml: {
      order: 'post',
      handler(html: string) {
        if (!siteOrigin) return html;
        const withImages = html.replace(
          /(<meta (?:property|name)="(?:og:image|twitter:image)" content=")([^"]*)(")/g,
          (_match, open: string, value: string, close: string) =>
            `${open}${/^https?:\/\//i.test(value) ? value : `${siteOrigin}${value}`}${close}`,
        );
        // The canonical URL is the app root: /lab is a client route of the same
        // document, so it must not compete with the homepage as a canonical.
        const root = `${siteOrigin}${base}`;
        const head =
          `    <meta property="og:url" content="${root}" />\n` +
          `    <link rel="canonical" href="${root}" />\n` +
          '  </head>';
        return withImages.replace('</head>', head);
      },
    },
  };
}

// `public/.htaccess` is written for the shared-hosting case (RewriteBase
// /draft/). A domain-root build would inherit that and rewrite into the wrong
// directory, so the copied file is re-pointed at the base the build actually
// used — `/` for a root deploy, `/draft/` for the subdirectory deploy.
function htaccessBase(): Plugin {
  let outDir = resolve('dist');
  let base = '/';
  return {
    name: 'naab-smurf-htaccess-base',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
      base = config.base;
    },
    async closeBundle() {
      const file = resolve(outDir, '.htaccess');
      try {
        const source = await readFile(file, 'utf8');
        const next = source.replace(/^(\s*RewriteBase\s+).*$/m, `$1${base}`);
        if (next !== source) await writeFile(file, next);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      }
    },
  };
}

export default defineConfig({
  base: process.env.VITE_BASE || '/',
  plugins: [react(), absoluteSocialImages(), htaccessBase()],
  build: {
    target: 'es2020',
    cssCodeSplit: true,
    assetsInlineLimit: 2048,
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
});
