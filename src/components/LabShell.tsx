import { useCallback, useEffect, useRef, useState } from 'react';
import { DATASET } from '../data/dataset';
import { HERO_BY_SLUG } from '../data/heroes';
import {
  createDraftState,
  defaultPositionFor,
  executeCommand,
  exportDraftCore,
  hasBoardContent,
  hasDraftContent,
  restoreDraftCore,
  type DraftCommand,
  type DraftState,
} from '../domain/draft';
import {
  decodeDraft,
  encodeDraft,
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
  // 'external' = another tab saved while this tab was open (conflict
  // banner); boot banners describe a saved draft found on entry.
  origin?: 'boot' | 'external';
}

interface LabBoot {
  share: DecodedShare | null;
  sharePayload: string | null;
  seed: LabSeed | null;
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

/** Returns false when persistence failed so the caller can tell the user once. */
function writeLocalDraft(state: DraftState): boolean {
  try {
    if (!hasDraftContent(state)) {
      localStorage.removeItem(STORAGE_KEY);
      return true;
    }
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ dataset: DATASET.id, patch: DATASET.gamePatch, core: exportDraftCore(state) }),
    );
    return true;
  } catch {
    // Private browsing or a full quota should never block drafting.
    return false;
  }
}

function buildSeededDraft(seed: LabSeed): DraftState {
  let state = createDraftState('quick', 'radiant');
  const place = (side: 'radiant' | 'dire', slug?: string) => {
    if (!slug) return;
    const hero = HERO_BY_SLUG.get(slug);
    if (!hero) return;
    const position = defaultPositionFor(hero.id, state[side]);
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
  place('radiant', seed.partnerSlug);
  place('dire', seed.enemySlug);
  return state;
}

function bootstrapLab(
  hadLegacyLabMigration: boolean,
  initialMode: DraftMode | null,
  initialSeed: LabSeed | null = null,
): LabBoot {
  if (typeof window === 'undefined') {
    const isSeeded = Boolean(initialSeed && (initialSeed.allySlug || initialSeed.partnerSlug || initialSeed.enemySlug));
    return {
      share: null,
      sharePayload: null,
      seed: initialSeed,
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
  // Back/Forward remount: the clean-URL replaceState stashed the share
  // payload (or Blitz seed) in history.state, so returning to this entry
  // restores what the user was looking at instead of a saved/fresh draft.
  const historyState = window.history.state as { naabShare?: unknown; naabSeed?: unknown } | null;
  const urlPayload = readSharePayload(location.search);
  // readSharePayload drops oversized payloads (>= 12,000 chars) as if absent;
  // check the raw `d` length so an oversized link still reports as unreadable
  // (and gets cleaned from the URL) instead of silently starting fresh.
  const rawPayload = new URLSearchParams(location.search).get('d');
  const oversizedShare = Boolean(rawPayload && rawPayload.length >= 12_000);
  const stashedPayload =
    !urlPayload && typeof historyState?.naabShare === 'string' ? historyState.naabShare : null;
  const sharePayload = urlPayload ?? stashedPayload;
  const share = oversizedShare
    ? null
    : sharePayload
      ? decodeDraft(sharePayload)
      : readShareFromLocation(location);
  const hasPayload = Boolean(urlPayload) || oversizedShare;
  const invalidShare = !share && hasPayload;
  const seed =
    initialSeed ??
    (historyState?.naabSeed && typeof historyState.naabSeed === 'object'
      ? (historyState.naabSeed as LabSeed)
      : null);
  const isSeeded = Boolean(seed && (seed.allySlug || seed.partnerSlug || seed.enemySlug));
  const urlMode = readLabMode(location);
  const activeMode: DraftMode = share
    ? share.state.mode
    : isSeeded
      ? 'quick'
      : (initialMode ?? urlMode ?? DEFAULT_MODE);
  const saved = readLocalDraft();
  const restored = !share && !isSeeded && saved && saved.state.mode === activeMode ? saved : null;
  const savedOtherMode = saved && (share || isSeeded || saved.state.mode !== activeMode) ? saved : null;
  // Protect any saved browser draft when a shared payload, seeded preview, or
  // different-mode entry opens another view until the user edits or dismisses.
  const hadUnloadedSave = Boolean(saved && (share || savedOtherMode || isSeeded));
  return {
    share,
    sharePayload: share ? sharePayload : null,
    seed,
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
  onOpenData: (event?: { currentTarget: HTMLElement }) => void;
  onOpenMeta?: () => void;
  onOpenBlitz?: () => void;
}) {
  const [boot] = useState(() => bootstrapLab(hadLegacyLabMigration, initialMode, initialSeed));
  const [state, setState] = useState<DraftState>(() => {
    if (boot.share) return boot.share.state;
    if (boot.seed && (boot.seed.allySlug || boot.seed.partnerSlug || boot.seed.enemySlug)) {
      return buildSeededDraft(boot.seed);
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
  // Dismissing the saved-draft banner is not an edit: protection of the saved
  // copy continues until the user actually edits, restores, or replaces it.
  const noticeDismissedRef = useRef(false);
  // Set when another tab saved a different draft; autosave pauses until the
  // user resolves the saved-draft banner instead of silently overwriting.
  const storagePausedRef = useRef(false);
  const saveWarnedRef = useRef(false);
  const externalInvalidWarnedRef = useRef(false);
  // The boot clean-URL step stashes the share/seed in history.state so
  // Back/refresh restores this entry. Once the user acts, the stash must
  // follow the live draft, or a refresh resurrects the original share/seed
  // and demotes the edited (autosaved) draft to the banner.
  const syncHistoryStash = useCallback((next: DraftState) => {
    const hs = window.history.state as { naabShare?: unknown; naabSeed?: unknown } | null;
    if (hs && ('naabShare' in hs || 'naabSeed' in hs)) {
      window.history.replaceState(
        { naabShare: encodeDraft(next) },
        '',
        `${window.location.pathname}${window.location.search}${window.location.hash}`,
      );
    }
  }, []);
  const savedDraftRef = useRef(savedDraft);
  useEffect(() => {
    savedDraftRef.current = savedDraft;
  }, [savedDraft]);

  const isSaveProtected = useCallback(
    () =>
      Boolean(
        savedDraftRef.current ||
          boot.hadUnloadedSave ||
          boot.isSeeded ||
          boot.share ||
          noticeDismissedRef.current ||
          storagePausedRef.current,
      ),
    [boot.hadUnloadedSave, boot.isSeeded, boot.share],
  );

  useEffect(() => {
    if (initialMode || hadLegacyLabMigration) onConsumedInitialMode();
    if (initialSeed) onConsumedInitialSeed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    if (isSaveProtected() && !touched.current) return;
    const timer = window.setTimeout(() => {
      // Re-check protection at fire time: a storage event (another tab
      // clearing/saving) can land inside the debounce window, and writing
      // then would resurrect a cleared draft or overwrite the other tab.
      if (isSaveProtected() && !touched.current) return;
      if (writeLocalDraft(state)) {
        // A later success re-arms the one-time warning for future failures.
        saveWarnedRef.current = false;
      } else if (!saveWarnedRef.current) {
        saveWarnedRef.current = true;
        notify('This draft could not be saved on this device (storage unavailable or full). It still works for this session and can be shared by link.', 'warn');
      }
    }, 280);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, savedDraft, isSaveProtected]);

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
    // Keep the payload on the history entry (not in the visible URL) so
    // Back to this entry after leaving the lab restores the shared draft.
    window.history.replaceState(
      boot.sharePayload ? { naabShare: boot.sharePayload } : window.history.state,
      '',
      nextHref,
    );
    if (boot.invalidShare) {
      notify(
        boot.restored
          ? 'That draft link could not be read. Your saved draft was restored instead.'
          : boot.savedOtherMode
            ? `That draft link could not be read. Your saved ${modeLabel(boot.savedOtherMode.state.mode)} draft is still on this device — restore it from the banner.`
            : 'That draft link could not be read. Starting a fresh draft.',
        'error',
      );
    }
    else if (boot.share?.warnings.length) notify('Shared draft opened with a compatibility warning.', 'warn');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Mode tabs intentionally REPLACE the current history entry instead of
  // pushing: the lab is one tool with switchable modes, so Back leaves the
  // lab rather than stepping through modes (and a popstate that only changes
  // ?mode= while mounted is re-synced to the live mode here instead of
  // resetting the draft mid-session).
  useEffect(() => {
    if (readRoute(window.location) !== 'lab' || readSharePayload(window.location.search)) return;
    const target = labHrefWithMode(state.mode);
    const current = `${window.location.pathname}${window.location.search}`;
    if (current !== target) window.history.replaceState(window.history.state, '', target);
  }, [state.mode]);

  useEffect(() => {
    const onPop = () => {
      if (readRoute(window.location) !== 'lab') return;
      const rawPayload = new URLSearchParams(window.location.search).get('d');
      if (rawPayload && rawPayload.length >= 12_000) {
        window.history.replaceState(window.history.state, '', labHrefWithMode(stateRef.current.mode));
        notify('That draft link could not be read. Keeping your current draft.', 'error');
        return;
      }
      const payload = readSharePayload(window.location.search);
      if (!payload) return;
      const decoded = decodeDraft(payload);
      if (!decoded) {
        // Back/Forward landed on an unreadable payload: clean the URL and
        // say so, exactly like a cold load, instead of leaving ?d= in place
        // with no notice (the mode-sync effect refuses to clean payloads).
        window.history.replaceState(window.history.state, '', labHrefWithMode(stateRef.current.mode));
        notify('That draft link could not be read. Keeping your current draft.', 'error');
        return;
      }
      if (decoded) {
        // Mirror cold load: stash the payload in history.state and take it
        // out of the address bar, or copying the URL after editing would
        // send the old draft.
        window.history.replaceState(
          { naabShare: payload },
          '',
          labHrefWithMode(decoded.state.mode),
        );
        stateRef.current = decoded.state;
        // Viewing a shared draft via Back is not an edit either: keep any
        // saved copy protected until the user acts on this view.
        touched.current = false;
        noticeDismissedRef.current = true;
        storagePausedRef.current = false;
        savedDraftRef.current = null;
        setState(decoded.state);
        setSavedDraft(null);
        setShareNotice(
          decoded.warnings.length
            ? decoded.warnings
            : ['Draft state, picks, bans and positions restored from this link.'],
        );
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [notify]);

  // Flush only on real pagehide or route unmount, reading live protection refs
  // so mid-session state/banner transitions never flush stale pre-conflict data.
  useEffect(() => {
    const flush = () => {
      if (isSaveProtected() && !touched.current) return;
      if (writeLocalDraft(stateRef.current)) saveWarnedRef.current = false;
    };
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [isSaveProtected]);

  // Another tab saved a different draft: pause autosave and offer that draft
  // through the saved-draft banner instead of overwriting each other silently.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      // localStorage.clear() in another tab fires with key === null and
      // removes our key too; treating it as unrelated would resurrect the
      // cleared draft on the next autosave/flush.
      if (event.key !== null && event.key !== STORAGE_KEY) return;
      if (!event.newValue) {
        // The saved draft is gone: a banner still offering to Restore it
        // would write back a draft another tab deliberately cleared.
        savedDraftRef.current = null;
        setSavedDraft(null);
        // Another tab cleared the saved draft. Pause autosave/flush so this
        // tab cannot resurrect it on pagehide/unmount; an explicit edit here
        // (apply) lifts the pause and starts a fresh saved draft.
        if (hasBoardContent(stateRef.current)) {
          touched.current = false;
          storagePausedRef.current = true;
          notify('Another tab cleared the saved draft on this device. Autosave is paused until you edit here.', 'warn');
        }
        return;
      }
      let parsed: { dataset?: unknown; core?: unknown };
      try {
        parsed = JSON.parse(event.newValue) as { dataset?: unknown; core?: unknown };
      } catch {
        // Unreadable external write (e.g. a newer format): protect it from
        // being overwritten by this tab until the user edits explicitly.
        touched.current = false;
        storagePausedRef.current = true;
        if (!externalInvalidWarnedRef.current) {
          externalInvalidWarnedRef.current = true;
          notify('Another tab saved draft data this version cannot read. Autosave is paused until you edit here.', 'warn');
        }
        return;
      }
      const externalState = restoreDraftCore(parsed.core ?? parsed);
      if (!externalState || !hasDraftContent(externalState)) {
        touched.current = false;
        storagePausedRef.current = true;
        if (!externalInvalidWarnedRef.current) {
          externalInvalidWarnedRef.current = true;
          notify('Another tab saved draft data this version cannot read. Autosave is paused until you edit here.', 'warn');
        }
        return;
      }
      if (JSON.stringify(exportDraftCore(externalState)) === JSON.stringify(exportDraftCore(stateRef.current))) return;
      // Clear touched synchronously so local autosave/flush cannot overwrite the
      // external tab's changes until the user explicitly edits or restores.
      touched.current = false;
      storagePausedRef.current = true;
      const nextSaved: RestoredDraft = {
        state: externalState,
        datasetId: typeof parsed.dataset === 'string' ? parsed.dataset : null,
        origin: 'external',
      };
      savedDraftRef.current = nextSaved;
      setSavedDraft(nextSaved);
      notify('Another tab saved draft changes on this device. Your autosave is paused until you choose.', 'warn');
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [notify]);

  const apply = useCallback(
    (command: DraftCommand) => {
      const result = executeCommand(stateRef.current, command);
      if (!result.ok) {
        notify(result.error ?? 'That action is not legal in the current draft state.', 'error');
        return false;
      }
      // A no-op (same state object: empty reset, re-selecting the current
      // config) or a configuration-only change (mode, first-pick, RAP
      // phase/side/role, swapping two empty lineups) must not lift
      // save-protection: autosave would then overwrite or delete a protected
      // saved draft before the user has placed a single hero.
      if (result.state === stateRef.current) return true;
      if (!touched.current && hasBoardContent(result.state)) {
        touched.current = true;
        noticeDismissedRef.current = false;
        storagePausedRef.current = false;
        savedDraftRef.current = null;
        setSavedDraft(null);
      }
      stateRef.current = result.state;
      setState(result.state);
      syncHistoryStash(result.state);
      return true;
    },
    [notify, syncHistoryStash],
  );

  const restoreSaved = () => {
    if (!savedDraft) return;
    touched.current = true;
    noticeDismissedRef.current = false;
    storagePausedRef.current = false;
    savedDraftRef.current = null;
    stateRef.current = savedDraft.state;
    setState(savedDraft.state);
    setSavedDraft(null);
    syncHistoryStash(savedDraft.state);
    if (savedDraft.datasetId && savedDraft.datasetId !== DATASET.id) {
      notify(
        `Your saved draft was restored from dataset ${savedDraft.datasetId}. Hero IDs are stable, but re-check patch-sensitive mechanics.`,
        'warn',
      );
    } else {
      notify(`${modeLabel(savedDraft.state.mode)} draft restored from this browser.`, 'info');
    }
  };

  const dismissSaved = () => {
    if (storagePausedRef.current && hasBoardContent(stateRef.current)) {
      // Cross-tab conflict while this tab holds a real draft: dismissing means
      // "keep the draft in this tab". Resume saving it immediately so
      // pre-conflict edits are not lost on close. When this tab has no board
      // content, fall through and keep the other tab's saved draft intact.
      touched.current = true;
      noticeDismissedRef.current = false;
      storagePausedRef.current = false;
      savedDraftRef.current = null;
      setSavedDraft(null);
      writeLocalDraft(stateRef.current);
      syncHistoryStash(stateRef.current);
      return;
    }
    // Dismissing the notice must not overwrite the saved copy with whatever
    // draft is currently on screen. Protection lifts only on a real edit.
    noticeDismissedRef.current = true;
    savedDraftRef.current = null;
    setSavedDraft(null);
    if (storagePausedRef.current) {
      notify('Saved draft kept. Autosave resumes when you place a hero here.', 'info');
    }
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
              dismissLabel:
                savedDraft.origin === 'external'
                  ? hasBoardContent(state)
                    ? "Dismiss and keep this tab's draft"
                    : 'Dismiss and keep the saved draft'
                  : undefined,
              note:
                savedDraft.origin === 'external'
                  ? "Another tab saved a draft on this device and autosave here is paused. Restore it, or dismiss to keep this tab's draft."
                  : boot.share
                    ? 'You opened a shared draft link. Restore your earlier draft whenever you want to replace it.'
                    : boot.isSeeded && savedDraft.state.mode === state.mode
                      ? 'You opened a hero setup from outside Draft Lab. Restore your earlier draft whenever you want to replace this preview.'
                      : state.mode !== 'quick'
                        ? `You opened in ${modeLabel(state.mode)}. Restore your earlier draft whenever you want to continue.`
                        : undefined,
            }
          : null
      }
      onRestoreSaved={restoreSaved}
      onDismissSaved={dismissSaved}
    />
  );
}
