import { describe, expect, it } from 'vitest';
import { assetHref, labHrefWithMode, legacyRedirect, normalizeBase, readLabMode, readRoute, routeHref } from './router';

const at = (pathname: string, search = '', hash = '') => ({ pathname, search, hash });

describe('router', () => {
  it('normalises a Vite base path', () => {
    expect(normalizeBase('/')).toBe('/');
    expect(normalizeBase('/draft/')).toBe('/draft/');
    expect(normalizeBase('/draft')).toBe('/draft/');
    expect(normalizeBase('./')).toBe('/');
    expect(normalizeBase('')).toBe('/');
  });

  it('builds clean absolute hrefs at the root and under /draft/', () => {
    expect(routeHref('home', '/')).toBe('/');
    expect(routeHref('lab', '/')).toBe('/lab');
    expect(routeHref('meta', '/')).toBe('/meta');
    expect(routeHref('blitz', '/')).toBe('/blitz');
    expect(routeHref('home', '/draft/')).toBe('/draft/');
    expect(routeHref('lab', '/draft/')).toBe('/draft/lab');
    expect(routeHref('meta', '/draft/')).toBe('/draft/meta');
    expect(routeHref('blitz', '/draft/')).toBe('/draft/blitz');
    expect(routeHref('lab', '/draft')).toBe('/draft/lab');
  });

  it('reads history routes, with or without a trailing slash', () => {
    expect(readRoute(at('/'), '/')).toBe('home');
    expect(readRoute(at('/lab'), '/')).toBe('lab');
    expect(readRoute(at('/lab/'), '/')).toBe('lab');
    expect(readRoute(at('/meta'), '/')).toBe('meta');
    expect(readRoute(at('/blitz/'), '/')).toBe('blitz');
    expect(readRoute(at('/lab', '?d=abc'), '/')).toBe('lab');
    expect(readRoute(at('/draft/'), '/draft/')).toBe('home');
    expect(readRoute(at('/draft'), '/draft/')).toBe('home');
    expect(readRoute(at('/draft/lab'), '/draft/')).toBe('lab');
    expect(readRoute(at('/draft/meta'), '/draft/')).toBe('meta');
    expect(readRoute(at('/draft/blitz'), '/draft/')).toBe('blitz');
    expect(readRoute(at('/draft/lab/'), '/draft/')).toBe('lab');
  });

  it('still resolves the legacy hash route', () => {
    expect(readRoute(at('/', '', '#/lab'), '/')).toBe('lab');
    expect(readRoute(at('/draft/', '', '#/lab'), '/draft/')).toBe('lab');
  });

  it('migrates legacy hash links and preserves the encoded draft', () => {
    expect(legacyRedirect(at('/', '', '#/lab'), '/')).toBe('/lab');
    expect(legacyRedirect(at('/draft/', '', '#/lab'), '/draft/')).toBe('/draft/lab');
    expect(legacyRedirect(at('/', '?d=payload', '#/lab'), '/')).toBe('/lab?d=payload');
    expect(legacyRedirect(at('/draft/', '?d=payload', '#/lab'), '/draft/')).toBe(
      '/draft/lab?d=payload',
    );
  });

  it('moves a share payload dropped on the app root to the lab route', () => {
    expect(legacyRedirect(at('/', '?d=payload'), '/')).toBe('/lab?d=payload');
    expect(legacyRedirect(at('/draft/', '?d=payload'), '/draft/')).toBe('/draft/lab?d=payload');
  });

  it('leaves clean and refreshed deep links untouched', () => {
    expect(legacyRedirect(at('/lab'), '/')).toBeNull();
    expect(legacyRedirect(at('/lab', '?d=payload'), '/')).toBeNull();
    expect(legacyRedirect(at('/draft/lab'), '/draft/')).toBeNull();
    expect(legacyRedirect(at('/draft/meta'), '/draft/')).toBeNull();
    expect(legacyRedirect(at('/draft/blitz'), '/draft/')).toBeNull();
    expect(legacyRedirect(at('/draft/lab', '?d=payload'), '/draft/')).toBeNull();
    expect(legacyRedirect(at('/'), '/')).toBeNull();
    expect(legacyRedirect(at('/draft/'), '/draft/')).toBeNull();
  });

  it('sends an unknown nested path back to the app root inside the subdirectory', () => {
    expect(legacyRedirect(at('/draft/captains'), '/draft/')).toBe('/draft/');
    expect(legacyRedirect(at('/draft/lab/extra'), '/draft/')).toBe('/draft/');
    expect(legacyRedirect(at('/draft/captains', '?d=payload'), '/draft/')).toBe('/draft/lab?d=payload');
  });

  it('builds base-aware asset hrefs for root and /draft/ deployments', () => {
    expect(assetHref('heroes/abaddon.png', '/')).toBe('/heroes/abaddon.png');
    expect(assetHref('heroes/abaddon.png', '/draft/')).toBe('/draft/heroes/abaddon.png');
    expect(assetHref('/heroes/abaddon.png', '/draft/')).toBe('/heroes/abaddon.png');
  });

  it('reads and builds explicit Lab mode URLs cleanly', () => {
    expect(readLabMode({ search: '' })).toBeNull();
    expect(readLabMode({ search: '?mode=captains' })).toBe('captains');
    expect(readLabMode({ search: '?mode=allpick' })).toBe('allpick');
    expect(readLabMode({ search: '?mode=bogus' })).toBeNull();
    expect(labHrefWithMode('quick', '/')).toBe('/lab');
    expect(labHrefWithMode('captains', '/')).toBe('/lab?mode=captains');
    expect(labHrefWithMode('allpick', '/draft/')).toBe('/draft/lab?mode=allpick');
  });
});
