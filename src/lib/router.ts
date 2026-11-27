/**
 * Minimal history router.
 *
 * The build's `base` is the only thing that knows the deployment directory, so
 * every href is derived from `import.meta.env.BASE_URL` ('/' in development and
 * at a domain root, '/draft/' for the shared-hosting build). Absolute-base
 * hrefs matter here: with a relative base, `/draft/lab` would resolve assets
 * against `/draft/lab/`.
 */

import type { DraftMode } from '../domain/types';

export type Route = 'home' | 'lab' | 'meta' | 'blitz';

const LAB_SEGMENT = 'lab';
const META_SEGMENT = 'meta';
const BLITZ_SEGMENT = 'blitz';

/** Vite always emits a trailing slash; normalise defensively. */
export function normalizeBase(base: string): string {
  if (!base || base === './' || base === '.') return '/';
  const withSlash = base.startsWith('/') ? base : `/${base}`;
  return withSlash.endsWith('/') ? withSlash : `${withSlash}/`;
}

export function basePath(): string {
  return normalizeBase(import.meta.env.BASE_URL || '/');
}

/** Clean, absolute href for a static asset in `public/`. */
export function assetHref(path: string, base: string = basePath()): string {
  if (/^(https?:)?\//i.test(path)) return path;
  return `${normalizeBase(base)}${path.replace(/^\/+/, '')}`;
}

/** Clean, absolute href for a route. */
export function routeHref(route: Route, base: string = basePath()): string {
  const root = normalizeBase(base);
  if (route === 'lab') return `${root}${LAB_SEGMENT}`;
  if (route === 'meta') return `${root}${META_SEGMENT}`;
  if (route === 'blitz') return `${root}${BLITZ_SEGMENT}`;
  return root;
}

/** Read an explicit Draft Lab mode query parameter (`?mode=captains|allpick|quick`). */
export function readLabMode(location: Pick<Location, 'search'>): DraftMode | null {
  const mode = new URLSearchParams(location.search).get('mode');
  return mode === 'captains' || mode === 'quick' || mode === 'allpick' ? mode : null;
}

/** Lab route URL that preserves Captains Mode or Ranked All Pick across refreshes. */
export function labHrefWithMode(mode: DraftMode, base: string = basePath()): string {
  const href = routeHref('lab', base);
  return mode === 'quick' ? href : `${href}?mode=${mode}`;
}

function normalizedPath(pathname: string): string {
  return pathname.endsWith('/') ? pathname : `${pathname}/`;
}

/** Read the route from a URL, including legacy `#/lab` links. */
export function readRoute(
  location: Pick<Location, 'pathname' | 'hash'>,
  base: string = basePath(),
): Route {
  if (location.hash.startsWith('#/lab')) return 'lab';
  const root = normalizeBase(base);
  const path = normalizedPath(location.pathname || '/');
  if (path === root || !path.startsWith(root)) return 'home';
  const tail = path.slice(root.length).replace(/\/+$/, '');
  if (tail === LAB_SEGMENT) return 'lab';
  if (tail === META_SEGMENT) return 'meta';
  if (tail === BLITZ_SEGMENT) return 'blitz';
  return 'home';
}

/**
 * Legacy URLs that must be rewritten before the app renders.
 * - `#/lab` (and `/draft/#/lab`) → the clean lab route.
 * - A share payload dropped on the homepage root → `/lab?d=…`.
 * - Any unknown path inside the app directory → the app root.
 *
 * The query string (the encoded draft) is preserved verbatim.
 */
export function legacyRedirect(
  location: Pick<Location, 'pathname' | 'search' | 'hash'>,
  base: string = basePath(),
): string | null {
  const root = normalizeBase(base);
  const search = location.search ?? '';

  if (location.hash.startsWith('#/lab')) return `${routeHref('lab', root)}${search}`;

  const route = readRoute(location, root);
  const path = normalizedPath(location.pathname || '/');
  const atRoot = path === root;

  if (!path.startsWith(root)) return `${root}${search}`;

  if (route === 'home' && new URLSearchParams(search).has('d')) {
    return `${routeHref('lab', root)}${search}`;
  }

  // Unknown path under the app directory (e.g. a stale /draft/captains link).
  if (route === 'home' && !atRoot) return `${root}${search}`;

  return null;
}

export interface NavigateOptions {
  replace?: boolean;
  search?: string;
}

export function navigate(route: Route, options: NavigateOptions = {}, base: string = basePath()): void {
  const search = options.search ?? '';
  const href = `${routeHref(route, base)}${search}`;
  const current = `${window.location.pathname}${window.location.search}`;
  if (current === href) return;
  if (options.replace) window.history.replaceState(null, '', href);
  else window.history.pushState(null, '', href);
}

/** Rewrite a legacy URL in place so a refresh lands on the clean route. */
export function migrateLegacyUrl(base: string = basePath()): boolean {
  if (typeof window === 'undefined') return false;
  const next = legacyRedirect(window.location, base);
  if (!next) return false;
  window.history.replaceState(null, '', next);
  return true;
}
