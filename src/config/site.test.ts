import { describe, expect, it } from 'vitest';
import { SITE, copyrightLine, currentYear, isConfiguredUrl, socialHref } from './site';

describe('site configuration', () => {
  it('declares all five channels in one place, without inventing destinations', () => {
    expect(SITE.socials.map((link) => link.id)).toEqual([
      'telegram',
      'instagram',
      'linkedin',
      'x',
      'github',
    ]);
    for (const link of SITE.socials) {
      expect(link.label.length).toBeGreaterThan(0);
      expect(link.url).toBe('');
      expect(socialHref(link)).toBeNull();
    }
    expect(SITE.parent).toEqual({ name: 'NaaB Tech', url: '' });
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
});
