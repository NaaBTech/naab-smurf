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
      name: string;
      short_name: string;
      display: string;
      start_url: string;
      scope: string;
      icons: Array<{ src: string }>;
    };
    expect(manifest.name).toContain('NaaB Smurf');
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
    expect(htaccess).toContain('RedirectMatch 404 (\\.(bak|swp|log)|~)$');
    expect(htaccess).not.toContain('([a-z0-9]{4000,})');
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
