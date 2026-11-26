import { useCallback, useEffect, useRef, useState } from 'react';
import { DATASET } from '../data/dataset';
import {
  createDraftState,
  executeCommand,
  exportDraftCore,
  hasDraftContent,
  restoreDraftCore,
  type DraftCommand,
  type DraftState,
} from '../domain/draft';
import {
  decodeDraft,
  readShareFromLocation,
  readSharePayload,
  type DecodedShare,
} from '../domain/share';
import type { DraftMode } from '../domain/types';
import { labHrefWithMode, readLabMode, readRoute } from '../lib/router';
import { LabPage } from './LabPage';
import type { ToastTone } from './Toast';

const STORAGE_KEY = 'naab-smurf.draft.v1';
const DEFAULT_MODE: DraftMode = 'quick';

interface RestoredDraft {
  state: DraftState;
  datasetId: string | null;
}

interface LabBoot {
  share: DecodedShare | null;
  invalidShare: boolean;
  activeMode: DraftMode;
  restored: RestoredDraft | null;
  savedOtherMode: RestoredDraft | null;
  hadUnloadedSave: boolean;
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
    if (!hasDraftContent(state)) {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return { state, datasetId: typeof parsed.dataset === 'string' ? parsed.dataset : null };
  } catch {
    return null;
  }
}

function writeLocalDraft(state: DraftState) {
  try {
    if (!hasDraftContent(state)) {
      localStorage.removeItem(STORAGE_KEY);
      return;
    }
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ dataset: DATASET.id, patch: DATASET.gamePatch, core: exportDraftCore(state) }),
    );
  } catch {
    // Private browsing or a full quota should never block drafting.
  }
}

function bootstrapLab(hadLegacyLabMigration: boolean, initialMode: DraftMode | null): LabBoot {
  if (typeof window === 'undefined') {
    return {
      share: null,
      invalidShare: false,
      activeMode: initialMode ?? DEFAULT_MODE,
      restored: null,
      savedOtherMode: null,
      hadUnloadedSave: false,
      cleanLabUrl: false,
    };
  }
  const location = window.location;
  const share = readShareFromLocation(location);
  const hasPayload = Boolean(readSharePayload(location.search));
  const invalidShare = !share && hasPayload;
  const urlMode = readLabMode(location);
  const activeMode: DraftMode = initialMode ?? urlMode ?? DEFAULT_MODE;
  const saved = readLocalDraft();
  const restored = saved && saved.state.mode === activeMode ? saved : null;
  const savedOtherMode = saved && saved.state.mode !== activeMode ? saved : null;
  // Protect any saved browser draft when a shared payload or a different-mode
  // entry opens another view until the user actually edits, restores or dismisses.
  const hadUnloadedSave = Boolean(saved && (share || savedOtherMode));
  return {
    share,
    invalidShare,
    activeMode,
    restored,
    savedOtherMode,
    hadUnloadedSave,
    cleanLabUrl: hasPayload || hadLegacyLabMigration,
  };
}

export function LabShell({
  initialMode,
  hadLegacyLabMigration,
  onConsumedInitialMode,
  notify,
  onHome,
  onOpenData,
}: {
  initialMode: DraftMode | null;
  hadLegacyLabMigration: boolean;
  onConsumedInitialMode: () => void;
  notify: (message: string, tone?: ToastTone) => void;
  onHome: () => void;
  onOpenData: () => void;
}) {
  const [boot] = useState(() => bootstrapLab(hadLegacyLabMigration, initialMode));
  const [state, setState] = useState<DraftState>(() => {
    if (boot.share) return boot.share.state;
    if (boot.restored) return boot.restored.state;
    return createDraftState(boot.activeMode, 'radiant');
  });
  const [savedDraft, setSavedDraft] = useState<RestoredDraft | null>(boot.savedOtherMode);
  const [shareNotice, setShareNotice] = useState<string[]>(() => {
    if (!boot.share) return [];
    return boot.share.warnings.length
      ? boot.share.warnings
      : ['Draft state, picks, bans and positions restored from this link.'];
  });
  const stateRef = useRef(state);
  const touched = useRef(false);

  useEffect(() => {
    if (initialMode) onConsumedInitialMode();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    if ((savedDraft || boot.hadUnloadedSave) && !touched.current) return;
    const timer = window.setTimeout(() => writeLocalDraft(state), 280);
    return () => window.clearTimeout(timer);
  }, [state, savedDraft, boot.hadUnloadedSave]);

  useEffect(() => {
    if (
      !boot.share &&
      !boot.invalidShare &&
      boot.restored?.datasetId &&
      boot.restored.datasetId !== DATASET.id
    ) {
      notify(
        `Your saved draft was restored from dataset ${boot.restored.datasetId}. Hero IDs are stable, but re-check patch-sensitive mechanics.`,
        'warn',
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!boot.cleanLabUrl) return;
    const nextHref = labHrefWithMode(boot.share ? boot.share.state.mode : boot.activeMode);
    window.history.replaceState(null, '', nextHref);
    if (boot.invalidShare) notify('That draft link could not be read. Starting a fresh draft.', 'error');
    else if (boot.share?.warnings.length) notify('Shared draft opened with a compatibility warning.', 'warn');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (readRoute(window.location) !== 'lab' || readSharePayload(window.location.search)) return;
    const target = labHrefWithMode(state.mode);
    const current = `${window.location.pathname}${window.location.search}`;
    if (current !== target) window.history.replaceState(null, '', target);
  }, [state.mode]);

  useEffect(() => {
    const onPop = () => {
      if (readRoute(window.location) !== 'lab') return;
      const payload = readSharePayload(window.location.search);
      if (!payload) return;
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
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    const flush = () => {
      if ((savedDraft || boot.hadUnloadedSave) && !touched.current) return;
      writeLocalDraft(stateRef.current);
    };
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [savedDraft, boot.hadUnloadedSave]);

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
    <LabPage
      state={state}
      apply={apply}
      notify={notify}
      onHome={onHome}
      onOpenData={onOpenData}
      shareNotice={shareNotice}
      onDismissShareNotice={() => setShareNotice([])}
      savedDraft={savedDraft ? { label: modeLabel(savedDraft.state.mode) } : null}
      onRestoreSaved={restoreSaved}
      onDismissSaved={dismissSaved}
    />
  );
}
