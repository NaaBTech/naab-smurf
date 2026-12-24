import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import type { DraftMode, LabSeed } from './domain/types';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import { HomePage } from './components/HomePage';
import { ToastViewport, useToasts } from './components/Toast';
import { migrateLegacyUrl, navigate, readRoute, type Route } from './lib/router';

// The Draft Lab, Meta Snapshot, Draft Blitz, and methodology notes are fetched
// lazily when opened so the homepage stays lightweight.
const DataNotes = lazy(() =>
  import('./components/DataNotes').then((module) => ({ default: module.DataNotes })),
);
const LabShell = lazy(() =>
  import('./components/LabShell').then((module) => ({ default: module.LabShell })),
);
const MetaPage = lazy(() =>
  import('./components/MetaPage').then((module) => ({ default: module.MetaPage })),
);
const BlitzPage = lazy(() =>
  import('./components/BlitzPage').then((module) => ({ default: module.BlitzPage })),
);

interface BootRoute {
  route: Route;
  migratedToLab: boolean;
}

function bootstrapRoute(): BootRoute {
  if (typeof window === 'undefined') return { route: 'home', migratedToLab: false };
  // One derivation for cold load and back/forward: migrate legacy URLs first,
  // then read the route from the result. A ?d= payload on a non-home route
  // (e.g. /meta?d=…) is ignored identically in both paths instead of cold-load
  // hijacking meta/blitz into the lab while the URL disagrees.
  const migrated = migrateLegacyUrl();
  const route = readRoute(window.location);
  return { route, migratedToLab: migrated && route === 'lab' };
}

const ROUTE_TITLES: Record<Route, string> = {
  home: 'NaaB Smurf — Dota 2 Draft Lab',
  lab: 'Draft Lab — NaaB Smurf',
  meta: 'Meta Snapshot — NaaB Smurf',
  blitz: 'Draft Blitz — NaaB Smurf',
};

export default function App() {
  const { toasts, notify, dismiss, pause, resume } = useToasts();
  const focusMainOnRoute = useRef(false);
  const [boot] = useState(bootstrapRoute);
  const [route, setRoute] = useState<Route>(boot.route);
  const routeRef = useRef<Route>(boot.route);
  // Set when a route change arrives from Back/Forward so the route effect
  // below leaves native scroll restoration (and focus) alone instead of
  // forcing scroll-to-top on every historical navigation.
  const popstateNavRef = useRef(false);
  const [migratedToLab, setMigratedToLab] = useState<boolean>(boot.migratedToLab);
  const [initialMode, setInitialMode] = useState<DraftMode | null>(null);
  const [initialSeed, setInitialSeed] = useState<LabSeed | null>(null);
  const [dataOpen, setDataOpen] = useState(false);
  // DataNotes is lazy: capture the trigger at click time so focus returns
  // there on close even if it moved while the chunk loaded.
  const dataTriggerRef = useRef<HTMLElement | null>(null);
  const openData = (event?: { currentTarget: HTMLElement }) => {
    const trigger = event?.currentTarget ?? (document.activeElement as HTMLElement | null);
    dataTriggerRef.current = trigger && trigger !== document.body ? trigger : null;
    setDataOpen(true);
  };

  useEffect(() => {
    document.title = ROUTE_TITLES[route];
  }, [route]);

  useEffect(() => {
    routeRef.current = route;
  }, [route]);

  useEffect(() => {
    const sync = () => {
      migrateLegacyUrl();
      const next = readRoute(window.location);
      if (next !== routeRef.current) popstateNavRef.current = true;
      setRoute(next);
    };
    window.addEventListener('popstate', sync);
    window.addEventListener('hashchange', sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener('hashchange', sync);
    };
  }, []);

  useEffect(() => {
    let anchorTimer: number | undefined;
    let focusRaf: number | undefined;
    const hash = window.location.hash;
    let anchored = false;
    if (hash && !hash.startsWith('#/')) {
      let target: HTMLElement | null = null;
      try {
        target = document.getElementById(decodeURIComponent(hash.slice(1)));
      } catch {
        target = document.getElementById(hash.slice(1));
      }
      if (target) {
        anchored = true;
        anchorTimer = window.setTimeout(() => target.scrollIntoView({ behavior: 'auto' }), 30);
      }
    }
    const fromPopstate = popstateNavRef.current;
    popstateNavRef.current = false;
    if (!anchored && !fromPopstate) {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    }
    // Programmatic navigation unmounts the clicked control, which would drop
    // focus to <body> and restart tabbing at the skip link. Move focus to the
    // destination <main> (retrying briefly while a lazy chunk mounts). This
    // only runs for our own nav actions, never for initial load or popstate.
    if (fromPopstate) focusMainOnRoute.current = false;
    if (!fromPopstate && focusMainOnRoute.current) {
      focusMainOnRoute.current = false;
      let attempts = 0;
      // The control that triggered navigation may persist across routes
      // (shared header); only a focus move *during* the load aborts rescue.
      const initialActive = document.activeElement;
      const tryFocus = () => {
        // Abort if the user already moved focus to a real control while the
        // lazy route loaded; keep retrying only while focus sits on <body>
        // (cap ~10s of rAF so a failed chunk cannot spin forever).
        const active = document.activeElement;
        if (
          active &&
          active !== initialActive &&
          active !== document.body &&
          active !== document.documentElement
        ) {
          return;
        }
        const main = document.querySelector<HTMLElement>('main#main, main[tabindex="-1"]');
        if (main) {
          main.focus({ preventScroll: true });
          return;
        }
        if (attempts++ < 600) focusRaf = window.requestAnimationFrame(tryFocus);
      };
      focusRaf = window.requestAnimationFrame(tryFocus);
    }
    return () => {
      if (anchorTimer !== undefined) window.clearTimeout(anchorTimer);
      if (focusRaf !== undefined) window.cancelAnimationFrame(focusRaf);
    };
  }, [route]);

  // Only arm the focus rescue when the route actually changes; arming it for
  // a same-route call would leave the flag set and steal focus on the *next*
  // unrelated navigation.
  const openLab = (mode?: DraftMode, seed?: LabSeed) => {
    const resolvedMode = seed ? 'quick' : mode;
    if (route !== 'lab') focusMainOnRoute.current = true;
    setInitialMode(resolvedMode ?? null);
    setInitialSeed(seed ?? null);
    navigate('lab', {
      search: resolvedMode && resolvedMode !== 'quick' ? `?mode=${resolvedMode}` : '',
      // Stash the seed on the history entry so Back to the lab after leaving
      // restores the seeded preview instead of a saved/fresh draft.
      state: seed ? { naabSeed: seed } : undefined,
    });
    setRoute('lab');
  };

  const openMeta = () => {
    if (route !== 'meta') focusMainOnRoute.current = true;
    navigate('meta');
    setRoute('meta');
  };

  const openBlitz = () => {
    if (route !== 'blitz') focusMainOnRoute.current = true;
    navigate('blitz');
    setRoute('blitz');
  };

  const goHome = () => {
    if (route !== 'home') focusMainOnRoute.current = true;
    navigate('home');
    setRoute('home');
  };

  const routeFallback = (
    <div className="route-loading" role="status" aria-live="polite">
      <span className="route-loading__sigil" aria-hidden="true" />
      <strong>
        {route === 'meta' ? 'Opening Meta Snapshot' : route === 'blitz' ? 'Opening Draft Blitz' : 'Opening Draft Lab'}
      </strong>
      <span>Loading hero roster and matchup sample…</span>
    </div>
  );

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      {route === 'home' ? (
        <AppErrorBoundary resetKey={route}>
          <HomePage
            onOpenLab={openLab}
            onOpenMeta={openMeta}
            onOpenBlitz={openBlitz}
            onOpenData={openData}
          />
        </AppErrorBoundary>
      ) : route === 'meta' ? (
        <AppErrorBoundary resetKey={route}>
          <Suspense fallback={routeFallback}>
            <MetaPage
              onHome={goHome}
              onOpenLab={() => openLab()}
              onOpenMeta={openMeta}
              onOpenBlitz={openBlitz}
              onOpenData={openData}
            />
          </Suspense>
        </AppErrorBoundary>
      ) : route === 'blitz' ? (
        <AppErrorBoundary resetKey={route}>
          <Suspense fallback={routeFallback}>
            <BlitzPage
              onHome={goHome}
              onOpenLab={(seed) => openLab('quick', seed)}
              onOpenMeta={openMeta}
              onOpenBlitz={openBlitz}
              onOpenData={openData}
            />
          </Suspense>
        </AppErrorBoundary>
      ) : (
        <AppErrorBoundary resetKey={route}>
          <Suspense fallback={routeFallback}>
            <LabShell
            initialMode={initialMode}
            initialSeed={initialSeed}
            hadLegacyLabMigration={migratedToLab}
            onConsumedInitialMode={() => {
              setInitialMode(null);
              setMigratedToLab(false);
            }}
            onConsumedInitialSeed={() => setInitialSeed(null)}
            notify={notify}
            onHome={goHome}
            onOpenData={openData}
            onOpenMeta={openMeta}
            onOpenBlitz={openBlitz}
            />
          </Suspense>
        </AppErrorBoundary>
      )}
      {dataOpen ? (
        <AppErrorBoundary
          compact
          resetKey="data-notes"
          onClose={() => setDataOpen(false)}
          restoreFocusTo={dataTriggerRef.current}
        >
          <Suspense fallback={null}>
            <DataNotes onClose={() => setDataOpen(false)} restoreFocusTo={dataTriggerRef.current} />
          </Suspense>
        </AppErrorBoundary>
      ) : null}
      <ToastViewport toasts={toasts} onDismiss={dismiss} onPause={pause} onResume={resume} />
    </div>
  );
}
