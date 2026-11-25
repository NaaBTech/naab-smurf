import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { DATASET } from './data/dataset';
import {
  createDraftState,
  executeCommand,
  exportDraftCore,
  restoreDraftCore,
  type DraftCommand,
  type DraftState,
} from './domain/draft';
import { decodeDraft, readShareFromLocation, readSharePayload, type DecodedShare } from './domain/share';
import type { DraftMode } from './domain/types';
import { DataNotes } from './components/DataNotes';
import { HomePage } from './components/HomePage';
import { ToastViewport, useToasts } from './components/Toast';
import { migrateLegacyUrl, navigate, readRoute, routeHref, type Route } from './lib/router';

// The Draft Lab, its analysis engine and the matchup table are only fetched
// when the route is opened. The homepage ships without them.
const LabPage = lazy(() =>
  import('./components/LabPage').then((module) => ({ default: module.LabPage })),
);

const STORAGE_KEY = 'naab-smurf.draft.v1';

/**
 * The mode a visitor lands in. Quick Draft is the default entry: it needs no
 * ban phase, no mode choice and no explanation.
 */
const DEFAULT_MODE: DraftMode = 'quick';

interface RestoredDraft {
  state: DraftState;
  datasetId: string | null;
}

interface Boot {
  route: Route;
  share: DecodedShare | null;
  invalidShare: boolean;
  /** A saved Quick Draft, safe to reopen on a normal visit. */
  restored: RestoredDraft | null;
  /** A saved Captains Mode / All Pick draft, offered rather than forced. */
  savedOtherMode: RestoredDraft | null;
  /** True when the address bar should be cleaned to `/lab` after boot. */
  cleanLabUrl: boolean;
}

function modeLabel(mode: DraftMode): string {
  return mode === 'captains' ? 'Captains Mode' : mode === 'allpick' ? 'Ranked All Pick' : 'Quick Draft';
}

function readLocalDraft(): RestoredDraft | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { dataset?: unknown; core?: unknown };
    const state = restoreDraftCore(parsed.core ?? parsed);
    if (!state) return null;
    // A dataset refresh must not silently throw away the user's draft. Hero
    // IDs are stable across rebuilds, so restore it and warn instead.
    return { state, datasetId: typeof parsed.dataset === 'string' ? parsed.dataset : null };
  } catch {
    return null;
  }
}

function writeLocalDraft(state: DraftState) {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ dataset: DATASET.id, patch: DATASET.gamePatch, core: exportDraftCore(state) }),
    );
  } catch {
    // Private browsing or a full quota should never block drafting.
  }
}

function bootstrap(): Boot {
  if (typeof window === 'undefined') {
    return {
      route: 'home',
      share: null,
      invalidShare: false,
      restored: null,
      savedOtherMode: null,
      cleanLabUrl: false,
    };
  }

  // `#/lab` and a share payload on the app root are rewritten before the first
  // render, so both the URL and the rendered route are already clean.
  const migrated = migrateLegacyUrl();
  const location = window.location;
  const share = readShareFromLocation(location);
  const hasPayload = Boolean(readSharePayload(location.search));
  const invalidShare = !share && hasPayload;
  const saved = readLocalDraft();
  const restored = saved && saved.state.mode === DEFAULT_MODE ? saved : null;
  const savedOtherMode = saved && saved.state.mode !== DEFAULT_MODE ? saved : null;

  const route: Route = share || invalidShare ? 'lab' : readRoute(location);
  return {
    route,
    share,
    invalidShare,
    restored,
    savedOtherMode,
    cleanLabUrl: hasPayload || (migrated && route === 'lab'),
  };
}

export default function App() {
  const { toasts, notify, dismiss } = useToasts();
  const [boot] = useState(bootstrap);
  const [route, setRoute] = useState<Route>(boot.route);
  const [state, setState] = useState<DraftState>(
    () => boot.share?.state ?? boot.restored?.state ?? createDraftState(DEFAULT_MODE, 'radiant'),
  );
  const [savedDraft, setSavedDraft] = useState<RestoredDraft | null>(boot.savedOtherMode);
  const [shareNotice, setShareNotice] = useState<string[]>(() => {
    if (!boot.share) return [];
    return boot.share.warnings.length
      ? boot.share.warnings
      : ['Draft state, picks, bans and positions restored from this link.'];
  });
  const [dataOpen, setDataOpen] = useState(false);
  const stateRef = useRef(state);
  const touched = useRef(false);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    // Do not overwrite a saved non-default draft just because the Lab opened in
    // Quick Draft. The first real action releases the guard.
    if (savedDraft && !touched.current) return;
    const timer = window.setTimeout(() => writeLocalDraft(state), 280);
    return () => window.clearTimeout(timer);
  }, [state, savedDraft]);

  useEffect(() => {
    if (!boot.share && !boot.invalidShare && boot.restored?.datasetId && boot.restored.datasetId !== DATASET.id) {
      notify(
        `Your saved draft was restored from dataset ${boot.restored.datasetId}. Hero IDs are stable, but re-check patch-sensitive mechanics.`,
        'warn',
      );
    }
    // Mount-only: this describes the state that was restored, not later edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!boot.cleanLabUrl) return;
    // Consume the payload: the address bar keeps the clean route, and reloading
    // never re-applies an old share over the user's edits.
    window.history.replaceState(null, '', routeHref('lab'));
    if (boot.invalidShare) notify('That draft link could not be read. Starting a fresh draft.', 'error');
    else if (boot.share?.warnings.length) notify('Shared draft opened with a compatibility warning.', 'warn');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const sync = () => {
      const next = readRoute(window.location);
      setRoute(next);
      // A back/forward step can land on a shared link; treat it as authoritative.
      if (next === 'lab') {
        const payload = readSharePayload(window.location.search);
        if (payload) {
          const decoded = decodeDraft(payload);
          if (decoded) {
            stateRef.current = decoded.state;
            setState(decoded.state);
            setSavedDraft(null);
            touched.current = true;
            setShareNotice(
              decoded.warnings.length
                ? decoded.warnings
                : ['Draft state, picks, bans and positions restored from this link.'],
            );
          }
        }
      }
    };
    window.addEventListener('popstate', sync);
    window.addEventListener('hashchange', sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener('hashchange', sync);
    };
  }, []);

  useEffect(() => {
    const flush = () => {
      if (savedDraft && !touched.current) return;
      writeLocalDraft(stateRef.current);
    };
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }, [savedDraft]);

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

  const apply = useCallback(
    (command: DraftCommand) => {
      const result = executeCommand(stateRef.current, command);
      if (!result.ok) {
        notify(result.error ?? 'That action is not legal in the current draft state.', 'error');
        return false;
      }
      if (!touched.current) {
        touched.current = true;
        setSavedDraft(null);
      }
      stateRef.current = result.state;
      setState(result.state);
      return true;
    },
    [notify],
  );

  const openLab = (mode?: DraftMode) => {
    if (mode && mode !== stateRef.current.mode) {
      apply({ type: 'setMode', mode });
    }
    navigate('lab');
    setRoute('lab');
  };

  const goHome = () => {
    navigate('home');
    setRoute('home');
  };

  const restoreSaved = () => {
    if (!savedDraft) return;
    touched.current = true;
    stateRef.current = savedDraft.state;
    setState(savedDraft.state);
    setSavedDraft(null);
    notify(`${modeLabel(savedDraft.state.mode)} draft restored from this browser.`, 'info');
  };

  const dismissSaved = () => {
    touched.current = true;
    setSavedDraft(null);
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
          <LabPage
            state={state}
            apply={apply}
            notify={notify}
            onHome={goHome}
            onOpenData={() => setDataOpen(true)}
            shareNotice={shareNotice}
            onDismissShareNotice={() => setShareNotice([])}
            savedDraft={savedDraft ? { label: modeLabel(savedDraft.state.mode) } : null}
            onRestoreSaved={restoreSaved}
            onDismissSaved={dismissSaved}
          />
        </Suspense>
      )}
      {dataOpen ? <DataNotes onClose={() => setDataOpen(false)} /> : null}
      <ToastViewport toasts={toasts} onDismiss={dismiss} />
    </div>
  );
}
