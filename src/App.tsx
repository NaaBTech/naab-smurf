import { Suspense, lazy, useEffect, useState } from 'react';
import type { DraftMode } from './domain/types';
import { DataNotes } from './components/DataNotes';
import { HomePage } from './components/HomePage';
import { ToastViewport, useToasts } from './components/Toast';
import { migrateLegacyUrl, navigate, readRoute, type Route } from './lib/router';

// The Draft Lab, hero profiles, draft engine and matchup table are only
// fetched when `/lab` is opened. The homepage ships without them.
const LabShell = lazy(() =>
  import('./components/LabShell').then((module) => ({ default: module.LabShell })),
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

export default function App() {
  const { toasts, notify, dismiss } = useToasts();
  const [boot] = useState(bootstrapRoute);
  const [route, setRoute] = useState<Route>(boot.route);
  const [initialMode, setInitialMode] = useState<DraftMode | null>(null);
  const [dataOpen, setDataOpen] = useState(false);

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

  const openLab = (mode?: DraftMode) => {
    setInitialMode(mode ?? null);
    navigate('lab', { search: mode && mode !== 'quick' ? `?mode=${mode}` : '' });
    setRoute('lab');
  };

  const goHome = () => {
    navigate('home');
    setRoute('home');
  };

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      {route === 'home' ? (
        <HomePage onOpenLab={openLab} onOpenData={() => setDataOpen(true)} />
      ) : (
        <Suspense
          fallback={
            <div className="route-loading" role="status" aria-live="polite">
              <span className="route-loading__sigil" aria-hidden="true" />
              <strong>Opening Draft Lab</strong>
              <span>Loading the draft engine and matchup sample…</span>
            </div>
          }
        >
          <LabShell
            initialMode={initialMode}
            hadLegacyLabMigration={boot.migratedToLab}
            onConsumedInitialMode={() => setInitialMode(null)}
            notify={notify}
            onHome={goHome}
            onOpenData={() => setDataOpen(true)}
          />
        </Suspense>
      )}
      {dataOpen ? <DataNotes onClose={() => setDataOpen(false)} /> : null}
      <ToastViewport toasts={toasts} onDismiss={dismiss} />
    </div>
  );
}
