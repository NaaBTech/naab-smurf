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
  // Truly absolute URLs (scheme or protocol-relative) pass through. A single
  // leading slash is app-relative shorthand, not a domain-root escape hatch:
  // under the /draft/ base it must still resolve inside the base.
  if (/^(https?:)?\/\//i.test(path)) return path;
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

/** Route named by a legacy hash link (`#/lab`, `#/meta`, `#/blitz`), segment-exact. */
export function legacyHashRoute(hash: string): Route | null {
  if (!hash.startsWith('#/')) return null;
  const segment = hash.slice(2).split(/[/?#]/)[0];
  if (segment === LAB_SEGMENT) return 'lab';
  if (segment === META_SEGMENT) return 'meta';
  if (segment === BLITZ_SEGMENT) return 'blitz';
  return null;
}

/** Read the route from a URL, including legacy `#/lab` links. */
export function readRoute(
  location: Pick<Location, 'pathname' | 'hash'>,
  base: string = basePath(),
): Route {
  const legacy = legacyHashRoute(location.hash);
  if (legacy) return legacy;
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

  const hashRoute = legacyHashRoute(location.hash);
  if (hashRoute) {
    // A payload may live inside the hash itself (`#/lab?d=…`); merge it with
    // any real query string instead of dropping it.
    const hashQueryIndex = location.hash.indexOf('?');
    const hashSearch = hashQueryIndex >= 0 ? location.hash.slice(hashQueryIndex + 1) : '';
    // A trailing fragment after the hash route/query (#/lab#section or
    // #/lab?d=…#section) survives the redirect.
    const fragmentIndex = location.hash.indexOf('#', 1);
    const fragment = fragmentIndex >= 0 ? location.hash.slice(fragmentIndex) : '';
    const hashParams = new URLSearchParams(
      fragment ? hashSearch.slice(0, hashSearch.length - fragment.length) : hashSearch,
    );
    // Merge with hash params winning: ?d=old#/lab?d=new must open the
    // payload the user actually clicked, not the stale search value
    // (URLSearchParams.get returns the first duplicate).
    const mergedParams = new URLSearchParams(search);
    for (const [key, value] of hashParams) mergedParams.set(key, value);
    const merged = mergedParams.toString();
    return `${routeHref(hashRoute, root)}${merged ? `?${merged}` : ''}${fragment}`;
  }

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
  /** history.state payload for the new entry (e.g. a Blitz seed for Back). */
  state?: unknown;
}

/**
 * SPA click interception for real <a href> navigation: only an unmodified
 * primary click is intercepted (keeping in-app routing); modified clicks
 * (Ctrl/Cmd/shift/middle) fall through so the link opens in a new tab and
 * the status bar shows the destination, like any link.
 */
export function interceptSpaClick(
  event: {
    button: number;
    metaKey: boolean;
    ctrlKey: boolean;
    shiftKey: boolean;
    altKey: boolean;
    preventDefault: () => void;
  },
  intent: () => void,
): void {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  intent();
}

export function navigate(route: Route, options: NavigateOptions = {}, base: string = basePath()): void {
  const search = options.search ?? '';
  const href = `${routeHref(route, base)}${search}`;
  // Include the hash: navigating to the current route while a #main fragment
  // is present must still push the clean URL instead of silently keeping it.
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (current === href && options.state === undefined) return;
  if (options.replace) window.history.replaceState(options.state ?? null, '', href);
  else window.history.pushState(options.state ?? null, '', href);
}

/** Rewrite a legacy URL in place so a refresh lands on the clean route. */
export function migrateLegacyUrl(base: string = basePath()): boolean {
  if (typeof window === 'undefined') return false;
  const next = legacyRedirect(window.location, base);
  if (!next) return false;
  window.history.replaceState(null, '', next);
  return true;
}
