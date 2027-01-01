import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SITE, copyrightLine, currentYear, isConfiguredUrl, socialHref } from './site';

describe('site configuration', () => {
  it('declares all five channels and the parent attribution in one place', () => {
    expect(SITE.socials.map((link) => link.id)).toEqual([
      'telegram',
      'instagram',
      'linkedin',
      'x',
      'github',
    ]);
    for (const link of SITE.socials) {
      expect(link.label.length).toBeGreaterThan(0);
      expect(socialHref(link)).toMatch(/^https:\/\//);
    }
    expect(SITE.parent).toEqual({ name: 'NaaB Tech', url: 'https://naabtech.ir' });
  });

  it('only treats absolute http(s) URLs as live links', () => {
    expect(isConfiguredUrl('https://t.me/naabsmurf')).toBe(true);
    expect(isConfiguredUrl('  https://example.com/page  ')).toBe(true);
    expect(isConfiguredUrl('http://example.com')).toBe(true);
    expect(isConfiguredUrl('t.me/naabsmurf')).toBe(false);
    expect(isConfiguredUrl('www.example.com')).toBe(false);
    expect(isConfiguredUrl('#method')).toBe(false);
    expect(isConfiguredUrl('javascript:alert(1)')).toBe(false);
    expect(isConfiguredUrl('')).toBe(false);
    expect(socialHref({ id: 'x', label: 'X', url: 'https://x.com/naab' })).toBe('https://x.com/naab');
  });

  it('computes the copyright year instead of hardcoding it', () => {
    expect(copyrightLine(new Date('2026-05-01T00:00:00Z'))).toBe(
      '© 2026 NaaB Smurf. All rights reserved.',
    );
    expect(copyrightLine(new Date('2031-01-01T00:00:00Z'))).toContain('2031');
    expect(currentYear()).toBe(new Date().getFullYear());
  });

  it('ships valid PWA manifest, base-aware index references, and hardened Apache routing', () => {
    const manifest = JSON.parse(readFileSync(resolve('public/site.webmanifest'), 'utf8')) as {
      id: string;
      name: string;
      short_name: string;
      display: string;
      start_url: string;
      scope: string;
      icons: Array<{ src: string }>;
    };
    expect(manifest.id).toBe('./');
    expect(manifest.name).toContain(SITE.brand);
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('./');
    expect(manifest.scope).toBe('./');
    expect(manifest.icons[0]?.src).toBe('favicon.svg');

    const html = readFileSync(resolve('index.html'), 'utf8');
    expect(html).toContain('href="%BASE_URL%favicon.svg"');
    expect(html).toContain('href="%BASE_URL%site.webmanifest"');
    expect(html).toContain('content="%BASE_URL%og-cover.png"');

    const htaccess = readFileSync(resolve('public/.htaccess'), 'utf8');
    expect(htaccess).toMatch(/^\s*RewriteBase\s+\/draft\/\s*$/m);
    expect(htaccess).toContain('RewriteRule . index.html [L]');
    // Missing file-like requests must 404 for real, never soft-404 as the shell.
    expect(htaccess).toContain('[R=404,L]');
    expect(htaccess).toContain('Content-Security-Policy');
    expect(htaccess).toContain("style-src-attr 'unsafe-inline'");
    expect(htaccess).toContain('Cross-Origin-Resource-Policy');
    // Strong HSTS, HTTPS only, deliberately no preload (2027-01-01 policy).
    expect(htaccess).toContain(
      'Header always set Strict-Transport-Security "max-age=31536000; includeSubDomains" env=HTTPS',
    );
    expect(htaccess).not.toMatch(/Strict-Transport-Security[^"\n]*preload/);
    expect(htaccess).toContain('RedirectMatch 404 (?i)(\\.(bak|swp|log)|~)$');
    expect(htaccess).not.toContain('([a-z0-9]{4000,})');

    // Brand/tagline copy in the static shell must track site.ts, the single
    // source of truth, instead of drifting as hand-copied strings.
    const title = /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? '';
    expect(title).toContain(SITE.brand);
    const ogTitle = /<meta property="og:title" content="([^"]*)"/.exec(html)?.[1] ?? '';
    expect(ogTitle).toContain(SITE.brand);
    const description =
      /<meta\s+name="description"\s+content="([^"]*)"/.exec(html)?.[1] ?? '';
    expect(description).toContain(SITE.tagline);
    // The .ico is a single embedded PNG; claiming 192x192 sizes for it is
    // wrong, so the link must declare sizes="any".
    expect(html).toContain('href="%BASE_URL%favicon.ico" sizes="any"');

    // Generic dotfile block (with only the .well-known exception) must run
    // before the real-file passthrough, or a stray-uploaded dotfile that
    // exists on disk would be served.
    const dotfileRule = 'RewriteCond %{REQUEST_URI} (^|/)\\.(?!well-known(/|$)) [NC]';
    expect(htaccess).toContain(dotfileRule);
    expect(htaccess.indexOf(dotfileRule)).toBeLessThan(
      htaccess.indexOf('RewriteCond %{REQUEST_FILENAME} -f'),
    );
    // Missing file-like requests 404 for any extension, not an allowlist.
    expect(htaccess).toContain('RewriteCond %{REQUEST_FILENAME} \\.[^/]+$');
    // REQUEST_FILENAME truncates at nonexistent directories, so a
    // query-safe REQUEST_URI condition covers nested missing files too.
    expect(htaccess).toContain('RewriteCond %{REQUEST_URI} ^[^?]*(\\.|%2e)[^/?]+(\\?.*)?$ [NC,OR]');
    // Sensitive stray uploads (keys, archives, databases) are denied too.
    expect(htaccess).toContain('key|pem|crt|p12|pfx|db|sqlite|dump|orig|save|zip|tar|gz|7z|rar');
    // Shell revalidates privately; 404s are never stored.
    expect(htaccess).toContain('Cache-Control "private, no-cache, must-revalidate"');
    expect(htaccess).toContain('Cache-Control "no-store" "expr=%{REQUEST_STATUS} >= 400"');
    // Single cache mechanism per type: hashed JS/CSS/woff2 are covered by
    // the immutable FilesMatch header, so mod_expires must not also emit a
    // Cache-Control for them (duplicate headers). Images keep expires.
    expect(htaccess).not.toMatch(/ExpiresByType\s+(font\/woff2|text\/css|text\/javascript|application\/javascript)/);
    expect(htaccess).toContain('ExpiresByType image/png');
    expect(htaccess).toContain('ExpiresByType image/svg+xml');
    // favicon.svg's only cache rule is the svg expires line above.
    expect(htaccess).toContain('<FilesMatch "^favicon\\.ico$">');
    expect(htaccess).not.toContain('favicon\\.(ico|svg)');
  });

  it('keeps the .htaccess header CSP and the build meta CSP identical apart from frame-ancestors', () => {
    const htaccess = readFileSync(resolve('public/.htaccess'), 'utf8');
    const headerCsp =
      /Header always set Content-Security-Policy "([^"]*)"/.exec(htaccess)?.[1] ?? '';
    expect(headerCsp).not.toBe('');

    // META_CSP in vite.config.ts is a concatenation of string literals;
    // join them back together to compare against the header copy.
    const viteConfig = readFileSync(resolve('vite.config.ts'), 'utf8');
    const metaBlock = /const META_CSP =([\s\S]*?";)\n/.exec(viteConfig)?.[1] ?? '';
    const metaCsp = [...metaBlock.matchAll(/"([^"]*)"/g)].map((m) => m[1]).join('');
    expect(metaCsp).not.toBe('');
    // frame-ancestors is ignored in meta tags, so it exists only in the
    // header; every other directive must match exactly, in order.
    expect(headerCsp).toBe(`${metaCsp}; frame-ancestors 'self';`);
    expect(metaCsp).toContain("base-uri 'none'");
  });

  it('keeps the index.html JSON-LD author/socials in sync with SITE and ships favicon.ico', () => {
    const html = readFileSync(resolve('index.html'), 'utf8');
    const match = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html);
    expect(match).not.toBeNull();
    const ld = JSON.parse(match![1]) as { author: { url: string; sameAs: string[] } };
    expect(ld.author.url).toBe(SITE.parent.url);
    const configured = SITE.socials.map((link) => link.url).filter((url) => url.startsWith('https://'));
    expect([...ld.author.sameAs].sort()).toEqual([...configured].sort());

    expect(html).toContain('href="%BASE_URL%favicon.ico"');
    expect(existsSync(resolve('public/favicon.ico'))).toBe(true);
    const ico = readFileSync(resolve('public/favicon.ico'));
    expect(ico.length).toBeGreaterThan(22);
    expect(ico[0]).toBe(0);
    expect(ico[2]).toBe(1); // ICONDIR type = icon
    expect(ico[4]).toBe(1); // image count
    // The embedded payload is the 192px PNG (PNG-signature after the 22-byte header).
    expect(Array.from(ico.subarray(22, 30))).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  });
});
