import { useCallback, useEffect, useRef, useState } from 'react';
import { DATASET } from '../data/dataset';
import { HERO_BY_SLUG } from '../data/heroes';
import {
  createDraftState,
  executeCommand,
  exportDraftCore,
  hasDraftContent,
  preferredPositionsFor,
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
import type { DraftMode, LabSeed } from '../domain/types';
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
  isSeeded: boolean;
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

function buildSeededDraft(seed: LabSeed): DraftState {
  let state = createDraftState('quick', 'radiant');
  const place = (side: 'radiant' | 'dire', slug?: string) => {
    if (!slug) return;
    const hero = HERO_BY_SLUG.get(slug);
    if (!hero) return;
    const position = preferredPositionsFor(hero.id)[0] ?? 1;
    const res = executeCommand(state, {
      type: 'pick',
      side,
      heroId: hero.id,
      slot: position - 1,
      position,
    });
    if (res.ok) state = res.state;
  };
  place('radiant', seed.allySlug);
  place('dire', seed.enemySlug);
  return state;
}

function bootstrapLab(
  hadLegacyLabMigration: boolean,
  initialMode: DraftMode | null,
  initialSeed: LabSeed | null = null,
): LabBoot {
  const isSeeded = Boolean(initialSeed && (initialSeed.allySlug || initialSeed.enemySlug));
  if (typeof window === 'undefined') {
    return {
      share: null,
      invalidShare: false,
      activeMode: isSeeded ? 'quick' : (initialMode ?? DEFAULT_MODE),
      restored: null,
      savedOtherMode: null,
      hadUnloadedSave: false,
      isSeeded,
      cleanLabUrl: false,
    };
  }
  const location = window.location;
  const share = readShareFromLocation(location);
  const hasPayload = Boolean(readSharePayload(location.search));
  const invalidShare = !share && hasPayload;
  const urlMode = readLabMode(location);
  const activeMode: DraftMode = isSeeded ? 'quick' : (initialMode ?? urlMode ?? DEFAULT_MODE);
  const saved = readLocalDraft();
  const restored = !isSeeded && saved && saved.state.mode === activeMode ? saved : null;
  const savedOtherMode = saved && (saved.state.mode !== activeMode || isSeeded) ? saved : null;
  // Protect any saved browser draft when a shared payload, seeded preview, or
  // different-mode entry opens another view until the user edits or dismisses.
  const hadUnloadedSave = Boolean(saved && (share || savedOtherMode || isSeeded));
  return {
    share,
    invalidShare,
    activeMode,
    restored,
    savedOtherMode,
    hadUnloadedSave,
    isSeeded,
    cleanLabUrl: hasPayload || hadLegacyLabMigration,
  };
}

export function LabShell({
  initialMode,
  initialSeed = null,
  hadLegacyLabMigration,
  onConsumedInitialMode,
  onConsumedInitialSeed,
  notify,
  onHome,
  onOpenData,
  onOpenMeta,
  onOpenBlitz,
}: {
  initialMode: DraftMode | null;
  initialSeed?: LabSeed | null;
  hadLegacyLabMigration: boolean;
  onConsumedInitialMode: () => void;
  onConsumedInitialSeed?: () => void;
  notify: (message: string, tone?: ToastTone) => void;
  onHome: () => void;
  onOpenData: () => void;
  onOpenMeta?: () => void;
  onOpenBlitz?: () => void;
}) {
  const [boot] = useState(() => bootstrapLab(hadLegacyLabMigration, initialMode, initialSeed));
  const [state, setState] = useState<DraftState>(() => {
    if (boot.share) return boot.share.state;
    if (initialSeed && (initialSeed.allySlug || initialSeed.enemySlug)) {
      return buildSeededDraft(initialSeed);
    }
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
    if (initialMode || hadLegacyLabMigration) onConsumedInitialMode();
    if (initialSeed) onConsumedInitialSeed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    if ((savedDraft || boot.hadUnloadedSave || boot.isSeeded) && !touched.current) return;
    const timer = window.setTimeout(() => writeLocalDraft(state), 280);
    return () => window.clearTimeout(timer);
  }, [state, savedDraft, boot.hadUnloadedSave, boot.isSeeded]);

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
      if ((savedDraft || boot.hadUnloadedSave || boot.isSeeded) && !touched.current) return;
      writeLocalDraft(stateRef.current);
    };
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [savedDraft, boot.hadUnloadedSave, boot.isSeeded]);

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
      onOpenMeta={onOpenMeta}
      onOpenBlitz={onOpenBlitz}
      shareNotice={shareNotice}
      onDismissShareNotice={() => setShareNotice([])}
      savedDraft={
        savedDraft
          ? {
              label: modeLabel(savedDraft.state.mode),
              note:
                boot.isSeeded && savedDraft.state.mode === state.mode
                  ? 'You opened a hero setup from outside Draft Lab. Restore your earlier draft whenever you want to replace this preview.'
                  : undefined,
            }
          : null
      }
      onRestoreSaved={restoreSaved}
      onDismissSaved={dismissSaved}
    />
  );
}
