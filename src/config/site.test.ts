import { readFileSync } from 'node:fs';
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
    expect(htaccess).toContain('Content-Security-Policy');
    expect(htaccess).toContain('RedirectMatch 404 (\\.(bak|swp|log)|~)$');
    expect(htaccess).not.toContain('([a-z0-9]{4000,})');
  });
});
