import { Suspense, lazy, useEffect, useState } from 'react';
import type { DraftMode, LabSeed } from './domain/types';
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
  const migrated = migrateLegacyUrl();
  const route = new URLSearchParams(window.location.search).has('d') ? 'lab' : readRoute(window.location);
  return { route, migratedToLab: migrated && route === 'lab' };
}

const ROUTE_TITLES: Record<Route, string> = {
  home: 'NaaB Smurf — Dota 2 Draft Lab',
  lab: 'Draft Lab — NaaB Smurf',
  meta: 'Meta Snapshot — NaaB Smurf',
  blitz: 'Draft Blitz — NaaB Smurf',
};

export default function App() {
  const { toasts, notify, dismiss } = useToasts();
  const [boot] = useState(bootstrapRoute);
  const [route, setRoute] = useState<Route>(boot.route);
  const [migratedToLab, setMigratedToLab] = useState<boolean>(boot.migratedToLab);
  const [initialMode, setInitialMode] = useState<DraftMode | null>(null);
  const [initialSeed, setInitialSeed] = useState<LabSeed | null>(null);
  const [dataOpen, setDataOpen] = useState(false);

  useEffect(() => {
    document.title = ROUTE_TITLES[route];
  }, [route]);

  useEffect(() => {
    const sync = () => {
      migrateLegacyUrl();
      setRoute(readRoute(window.location));
    };
    window.addEventListener('popstate', sync);
    window.addEventListener('hashchange', sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener('hashchange', sync);
    };
  }, []);

  useEffect(() => {
    const hash = window.location.hash;
    if (hash && !hash.startsWith('#/')) {
      let target: HTMLElement | null = null;
      try {
        target = document.getElementById(decodeURIComponent(hash.slice(1)));
      } catch {
        target = document.getElementById(hash.slice(1));
      }
      if (target) {
        window.setTimeout(() => target.scrollIntoView({ behavior: 'auto' }), 30);
        return;
      }
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [route]);

  const openLab = (mode?: DraftMode, seed?: LabSeed) => {
    const resolvedMode = seed ? 'quick' : mode;
    setInitialMode(resolvedMode ?? null);
    setInitialSeed(seed ?? null);
    navigate('lab', { search: resolvedMode && resolvedMode !== 'quick' ? `?mode=${resolvedMode}` : '' });
    setRoute('lab');
  };

  const openMeta = () => {
    navigate('meta');
    setRoute('meta');
  };

  const openBlitz = () => {
    navigate('blitz');
    setRoute('blitz');
  };

  const goHome = () => {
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
        <HomePage
          onOpenLab={openLab}
          onOpenMeta={openMeta}
          onOpenBlitz={openBlitz}
          onOpenData={() => setDataOpen(true)}
        />
      ) : route === 'meta' ? (
        <Suspense fallback={routeFallback}>
          <MetaPage
            onHome={goHome}
            onOpenLab={() => openLab()}
            onOpenMeta={openMeta}
            onOpenBlitz={openBlitz}
            onOpenData={() => setDataOpen(true)}
          />
        </Suspense>
      ) : route === 'blitz' ? (
        <Suspense fallback={routeFallback}>
          <BlitzPage
            onHome={goHome}
            onOpenLab={(seed) => openLab('quick', seed)}
            onOpenMeta={openMeta}
            onOpenBlitz={openBlitz}
            onOpenData={() => setDataOpen(true)}
          />
        </Suspense>
      ) : (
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
            onOpenData={() => setDataOpen(true)}
            onOpenMeta={openMeta}
            onOpenBlitz={openBlitz}
          />
        </Suspense>
      )}
      {dataOpen ? (
        <Suspense fallback={null}>
          <DataNotes onClose={() => setDataOpen(false)} />
        </Suspense>
      ) : null}
      <ToastViewport toasts={toasts} onDismiss={dismiss} />
    </div>
  );
}
