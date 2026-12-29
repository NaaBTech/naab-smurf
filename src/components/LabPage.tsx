import { useEffect, useRef, useState } from 'react';
import '../styles/controls.css';
import '../styles/lab.css';
import { SITE, copyrightLine, isConfiguredUrl } from '../config/site';
import { DATASET, HERO_BY_ID } from '../data';
import { DEFAULT_CONTEXT, type AnalysisContext } from '../domain/analysis';
import {
  currentCmAction,
  defaultPositionFor,
  getTeamPicks,
  hasBoardContent,
  openPositions,
  rapMaxPerTeam,
  type DraftCommand,
  type DraftState,
} from '../domain/draft';
import { POSITION_LABELS, RAP_BAN_TOTAL } from '../domain/rules';
import type { DraftMode, Hero, Position, Side } from '../domain/types';
import { AnalysisPanel } from './AnalysisPanel';
import { CustomSelect } from './CustomSelect';
import { DraftBoard } from './DraftBoard';
import { HeroPicker } from './HeroPicker';
import { Icon } from './Icon';
import { ShareDialog } from './ShareDialog';
import { SocialButtons } from './SiteFooter';
import { SubpageHeader } from './SubpageChrome';
import type { ToastTone } from './Toast';
import { formatDate } from '../lib/format';
import { shortcutLetter } from '../lib/keyboard';
import { assetHref, interceptSpaClick, routeHref } from '../lib/router';

interface Target {
  side: Side;
  slot: number;
  position: Position;
  locked?: boolean;
}

const MODES: Array<{ id: DraftMode; label: string; short: string; icon: 'crosshair' | 'users' | 'layers' }> = [
  { id: 'captains', label: 'Captains Mode', short: 'Captains', icon: 'crosshair' },
  { id: 'quick', label: 'Quick Draft', short: 'Quick', icon: 'users' },
  { id: 'allpick', label: 'Ranked All Pick', short: 'All Pick', icon: 'layers' },
];

function firstTarget(state: DraftState, side: Side): Target | null {
  const slot = state[side].picks.findIndex((pick) => pick === null);
  if (slot < 0) return null;
  const position = openPositions(state, side)[0] ?? ((slot + 1) as Position);
  return { side, slot, position, locked: false };
}

function nextTarget(state: DraftState, side: Side, usedSlot: number, usedPosition: Position): Target | null {
  const slot = state[side].picks.findIndex((pick, index) => pick === null && index !== usedSlot);
  if (slot >= 0) {
    const position = openPositions(state, side).find((pos) => pos !== usedPosition) ?? ((slot + 1) as Position);
    return { side, slot, position, locked: false };
  }
  const other: Side = side === 'radiant' ? 'dire' : 'radiant';
  return firstTarget(state, other);
}

export function LabPage({
  state,
  apply,
  notify,
  onHome,
  onOpenData,
  onOpenMeta,
  onOpenBlitz,
  shareNotice,
  onDismissShareNotice,
  savedDraft = null,
  onRestoreSaved,
  onDismissSaved,
}: {
  state: DraftState;
  apply: (command: DraftCommand) => boolean;
  notify: (message: string, tone?: ToastTone) => void;
  onHome: () => void;
  onOpenData: (event?: { currentTarget: HTMLElement }) => void;
  onOpenMeta?: () => void;
  onOpenBlitz?: () => void;
  shareNotice: string[];
  onDismissShareNotice: () => void;
  /** A saved draft in another mode (or behind a seeded preview), offered instead of forced on entry. */
  savedDraft?: { label: string; note?: string; dismissLabel?: string } | null;
  onRestoreSaved?: () => void;
  onDismissSaved?: () => void;
}) {
  const [analysisSide, setAnalysisSide] = useState<Side>('radiant');
  const [position, setPosition] = useState<Position | 0>(0);
  const [mobileTab, setMobileTab] = useState<'board' | 'heroes' | 'analysis'>('board');
  const [target, setTarget] = useState<Target | null>(null);
  // Ranked All Pick records revealed picks for either team; `userSide` remains
  // your own identity so switching who you are recording does not change which
  // side the assistant recommends for.
  const [rapTarget, setRapTarget] = useState<Side>('radiant');
  const [rapTargetPos, setRapTargetPos] = useState<{ side: Side; position: Position } | null>(null);
  const [focusSignal, setFocusSignal] = useState(0);
  const [shareOpen, setShareOpen] = useState(false);
  const [banEntry, setBanEntry] = useState(false);
  const labRootRef = useRef<HTMLDivElement>(null);
  const labStatusRef = useRef<HTMLDivElement>(null);

  // The status bar wraps to two rows at some widths/modes (e.g. All Pick at
  // ~1440px), which would leave sticky columns sliding underneath it at
  // their fixed assumed offset. Publish the measured height as a CSS
  // variable the sticky-column offsets consume.
  useEffect(() => {
    const root = labRootRef.current;
    const status = labStatusRef.current;
    if (!root || !status || typeof ResizeObserver === 'undefined') return;
    const apply = () => {
      if (status.offsetHeight > 0) {
        root.style.setProperty('--lab-status-h', `${status.offsetHeight}px`);
      }
    };
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(status);
    return () => observer.disconnect();
  }, []);
  const action = currentCmAction(state);
  // Game mechanics are always analysed at the verified version and all-rank
  // statistics, matching the data actually shipped in the build.
  const context: AnalysisContext = DEFAULT_CONTEXT;

  useEffect(() => {
    if (state.mode === 'quick') {
      setAnalysisSide('radiant');
    }
  }, [state.mode]);

  useEffect(() => {
    if (state.mode !== 'captains') return;
    const current = currentCmAction(state);
    if (current) setAnalysisSide(current.side);
    // Track CM turns/first-pick only; state object changes every turn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.mode, state.cmTurn, state.firstPick]);

  useEffect(() => {
    if (state.mode !== 'allpick') return;
    setAnalysisSide(state.allPick.userSide);
    setRapTarget(state.allPick.userSide);
  }, [state.mode, state.allPick.userSide]);

  const nextOpenRole = openPositions(state, analysisSide)[0] ?? 0;

  useEffect(() => {
    if (state.mode === 'quick') {
      setPosition(target?.locked ? target.position : 0);
      return;
    }
    const userRole =
      state.mode === 'allpick'
        ? rapTargetPos?.side === analysisSide
          ? rapTargetPos.position
          : analysisSide === state.allPick.userSide
            ? state.allPick.userPosition
            : nextOpenRole
        : nextOpenRole;
    setPosition(userRole);
  }, [analysisSide, state.mode, state.cmTurn, state.allPick.userSide, state.allPick.userPosition, nextOpenRole, target, rapTargetPos]);

  useEffect(() => {
    if (state.mode !== 'allpick') setRapTargetPos(null);
    if (state.mode !== 'quick') {
      setTarget(null);
      setBanEntry(false);
      return;
    }
    setTarget((current) => {
      if (!current) return firstTarget(state, analysisSide);
      const occupant = state[current.side].picks[current.slot];
      if (occupant) {
        return occupant.position === current.position
          ? { ...current, locked: true }
          : { ...current, position: occupant.position, locked: true };
      }
      const open = openPositions(state, current.side);
      if (open.length === 0) return firstTarget(state, current.side === 'radiant' ? 'dire' : 'radiant');
      if (!open.includes(current.position)) return { ...current, position: open[0], locked: false };
      return current;
    });
  }, [state.mode, state.radiant, state.dire, analysisSide]);

  useEffect(() => {
    if (state.mode === 'quick' && target && target.side !== analysisSide) {
      setAnalysisSide(target.side);
    }
  }, [state.mode, target, analysisSide]);

  const activeSide: Side =
    state.mode === 'allpick' ? rapTarget : state.mode === 'quick' ? target?.side ?? analysisSide : analysisSide;

  const targetPick = state.mode === 'quick' && target ? state[target.side].picks[target.slot] : null;
  const targetPosition = target?.position ?? (targetPick?.position as Position | undefined) ?? 1;
  const rapExplicitPosition =
    state.mode === 'allpick' &&
    rapTargetPos?.side === activeSide &&
    openPositions(state, activeSide).includes(rapTargetPos.position)
      ? rapTargetPos.position
      : undefined;
  const pickerTargetPosition: Position | undefined =
    state.mode === 'quick'
      ? target?.locked
        ? target.position
        : targetPick?.position
      : state.mode === 'allpick'
        ? rapExplicitPosition ??
          (activeSide === state.allPick.userSide &&
          openPositions(state, activeSide).includes(state.allPick.userPosition)
            ? state.allPick.userPosition
            : undefined)
        : undefined;

  const totalPicks = getTeamPicks(state, 'radiant').length + getTeamPicks(state, 'dire').length;
  const activeSideOpen = openPositions(state, activeSide).length;

  const targetLabel =
    state.mode === 'captains'
      ? action
        ? `${action.side === 'radiant' ? 'Radiant' : 'Dire'} ${action.kind} · turn ${state.cmTurn + 1}`
        : 'Draft complete'
      : state.mode === 'quick'
        ? targetPick
          ? `Replace on ${target?.side === 'radiant' ? 'Radiant' : 'Dire'} · ${POSITION_LABELS[targetPosition]}`
          : target?.locked
            ? `Add to ${activeSide === 'radiant' ? 'Radiant' : 'Dire'} · ${POSITION_LABELS[targetPosition]}`
            : target
              ? `Auto role · Add to ${activeSide === 'radiant' ? 'Radiant' : 'Dire'}`
              : totalPicks >= 10
                ? 'Both lineups full'
                : `${activeSide === 'radiant' ? 'Radiant' : 'Dire'} lineup full`
        : banEntry
          ? 'Record a known system ban'
          : rapExplicitPosition
            ? `Add revealed pick · ${rapTarget === 'radiant' ? 'Radiant' : 'Dire'} · ${POSITION_LABELS[rapExplicitPosition]}`
            : `Add revealed pick · ${rapTarget === 'radiant' ? 'Radiant' : 'Dire'}`;

  const targetDetail =
    state.mode === 'captains'
      ? action
        ? `Turn ${state.cmTurn + 1} of 24 · click commits a ${action.kind}.`
        : 'All 24 actions recorded. Undo or reset to draft again.'
      : state.mode === 'quick'
        ? activeSideOpen > 0
          ? target?.locked
            ? `${activeSideOpen} open · slot locked; pick a hero or choose another slot.`
            : `${activeSideOpen} open · auto-assigns best open role, or click any board slot first.`
          : 'Lineup full · switch sides or click a filled slot to replace.'
        : banEntry
          ? `${state.allPick.bans.length} of ${RAP_BAN_TOTAL} visible system bans.`
          : `Phase ${state.allPick.phase} · up to ${rapMaxPerTeam(state.allPick.phase)}/team · enemy picks auto-fit.`;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
      const key = shortcutLetter(event);
      const isUndo = key === 'z' && !event.shiftKey;
      const isRedo = (key === 'z' && event.shiftKey) || (key === 'y' && !event.shiftKey);
      if (!isUndo && !isRedo) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      if (document.querySelector('[role="combobox"][aria-expanded="true"]')) return;
      const target = event.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      event.preventDefault();
      if (apply({ type: isRedo ? 'redo' : 'undo' })) {
        setTarget(null);
        setRapTargetPos(null);
        notify(isRedo ? 'Redid the draft action.' : 'Undid the last draft action.', 'info');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [apply, notify]);

  const changeMode = (mode: DraftMode) => {
    if (mode === state.mode) return;
    if (apply({ type: 'setMode', mode })) {
      setMobileTab('board');
      setTarget(null);
      setRapTargetPos(null);
      notify(
        `${MODES.find((item) => item.id === mode)?.label} loaded. Previous draft is available via Undo.`,
        'info',
      );
    }
  };

  const openPicker = () => {
    setMobileTab('heroes');
    setFocusSignal((value) => value + 1);
  };

  // Team-header "Add hero / Hero pool" must target that team, not whatever
  // side the picker happened to be on.
  const openPickerForSide = (side?: Side) => {
    if (side) {
      if (state.mode === 'captains') setAnalysisSide(side);
      else {
        if (state.mode === 'allpick') setBanEntry(false);
        handleTargetSide(side);
      }
    }
    openPicker();
  };

  // Switching back to the board column unmounts/hides the column holding the
  // focused picker or analysis button; without a rescue focus falls to
  // <body>. On the single-column layout, land on the board heading instead.
  const focusBoardOnMobile = () => {
    if (typeof window === 'undefined' || !window.matchMedia('(max-width: 1279px)').matches) return;
    window.requestAnimationFrame(() => {
      document.getElementById('board-title')?.focus({ preventScroll: true });
    });
  };

  // Banner/toggle rescues: the clicked control unmounts with its banner, so
  // land on the board heading (or the surviving toggle) instead of <body>.
  const focusBoardTitle = () => {
    window.requestAnimationFrame(() => {
      document.getElementById('board-title')?.focus({ preventScroll: true });
    });
  };
  const recordBansRef = useRef<HTMLButtonElement>(null);
  const undoRef = useRef<HTMLButtonElement>(null);
  const redoRef = useRef<HTMLButtonElement>(null);
  // Undo/redo can disable themselves (last history step): move focus to the
  // other history button when it is enabled, else the board title.
  const rescueHistoryFocus = (self: 'undo' | 'redo') => {
    window.requestAnimationFrame(() => {
      const selfEl = self === 'undo' ? undoRef.current : redoRef.current;
      if (selfEl && !selfEl.disabled) return;
      const other = self === 'undo' ? redoRef.current : undoRef.current;
      if (other && !other.disabled) other.focus({ preventScroll: true });
      else document.getElementById('board-title')?.focus({ preventScroll: true });
    });
  };

  const handleSelect = (hero: Hero, requestedSide?: Side) => {
    if (state.mode === 'captains') {
      if (!action) {
        notify('The draft is complete. Reset or undo to keep drafting.', 'warn');
        return;
      }
      const ok = apply({ type: action.kind, side: action.side, heroId: hero.id });
      if (ok) {
        notify(
          `${hero.name} ${action.kind === 'ban' ? 'banned' : 'picked'} for ${action.side === 'radiant' ? 'Radiant' : 'Dire'}.`,
          action.kind === 'ban' ? 'info' : 'success',
        );
        setMobileTab('board');
        focusBoardOnMobile();
      }
      return;
    }

    if (state.mode === 'quick') {
      const preferredSide = requestedSide ?? activeSide;
      const spot =
        target && (!requestedSide || target.side === requestedSide)
          ? target
          : firstTarget(state, preferredSide);
      if (!spot) {
        notify('That lineup is full. Remove a hero or switch sides.', 'warn');
        return;
      }
      const existing = state[spot.side].picks[spot.slot];
      if (existing?.heroId === hero.id) {
        notify(`${hero.name} already occupies that slot.`, 'info');
        return;
      }
      const team = state[spot.side];
      const assignedPosition = existing
        ? existing.position
        : spot.locked
          ? team.picks.some((pick) => pick?.position === spot.position)
            ? defaultPositionFor(hero.id, team)
            : spot.position
          : defaultPositionFor(hero.id, team);
      const ok = existing
        ? apply({ type: 'replace', side: spot.side, heroId: existing.heroId, newHeroId: hero.id })
        : apply({ type: 'pick', side: spot.side, heroId: hero.id, slot: spot.slot, position: assignedPosition });
      if (ok) {
        notify(
          `${hero.name} ${existing ? 'replaces' : 'joins'} ${spot.side === 'radiant' ? 'Radiant' : 'Dire'} at ${POSITION_LABELS[assignedPosition]}.`,
          'success',
        );
        const upcoming = nextTarget(state, spot.side, spot.slot, assignedPosition);
        setTarget(upcoming);
        setAnalysisSide(upcoming?.side ?? spot.side);
        setMobileTab('board');
        focusBoardOnMobile();
      }
      return;
    }

    if (banEntry && !requestedSide) {
      if (apply({ type: 'rapBan', heroId: hero.id })) {
        notify(`${hero.name} recorded as a known ban.`, 'info');
      }
      return;
    }
    const side = requestedSide ?? rapTarget;
    if (getTeamPicks(state, side).length >= 5) {
      notify('Five revealed picks are already placed on that side.', 'warn');
      return;
    }
    // Use the tapped empty role row if present; otherwise reuse the player's
    // declared role on their own team (when free) or let enemy picks auto-fit.
    const explicitPos = rapTargetPos?.side === side ? rapTargetPos.position : undefined;
    const position = explicitPos ?? (side === state.allPick.userSide ? state.allPick.userPosition : undefined);
    const ok = apply({ type: 'pick', side, heroId: hero.id, position });
    if (ok) {
      setRapTargetPos(null);
      notify(`${hero.name} added to ${side === 'radiant' ? 'Radiant' : 'Dire'} revealed picks.`, 'success');
      setMobileTab('board');
      focusBoardOnMobile();
    }
  };

  const handleBan = (hero: Hero) => {
    if (state.mode !== 'captains' || !action || action.kind !== 'ban' || action.side !== analysisSide) {
      notify('There is no ban window for this side right now.', 'warn');
      return;
    }
    if (apply({ type: 'ban', side: action.side, heroId: hero.id })) {
      notify(`${hero.name} banned for ${action.side === 'radiant' ? 'Radiant' : 'Dire'}.`, 'info');
    }
  };

  const handleTargetSide = (side: Side) => {
    if (state.mode === 'quick') {
      setTarget(firstTarget(state, side));
      setAnalysisSide(side);
      return;
    }
    if (state.mode === 'allpick') {
      setRapTarget(side);
      setRapTargetPos(null);
      setAnalysisSide(side);
    }
  };

  const handleFocusSlot = (side: Side, slot?: number, slotPosition?: Position) => {
    if (state.mode === 'quick') {
      const targetSlot = slot ?? 0;
      const pick = state[side].picks[targetSlot];
      const nextPos = pick?.position ?? slotPosition ?? ((targetSlot + 1) as Position);
      setTarget({ side, slot: targetSlot, position: nextPos, locked: Boolean(pick || slotPosition) });
      setAnalysisSide(side);
      openPicker();
      return;
    }
    if (state.mode === 'allpick') {
      setBanEntry(false);
      setRapTarget(side);
      setRapTargetPos(slotPosition ? { side, position: slotPosition } : null);
      setAnalysisSide(side);
      openPicker();
      return;
    }
    setAnalysisSide(side);
  };

  const handleDropHeroOnSlot = (heroId: number, toSide: Side, toPosition: Position) => {
    const hero = HERO_BY_ID.get(heroId);
    if (!hero) return;
    const sideLabel = toSide === 'radiant' ? 'Radiant' : 'Dire';

    if (state.mode === 'captains') {
      if (!action) {
        notify('The draft is complete. Reset or undo to keep drafting.', 'warn');
        return;
      }
      const cmCommand =
        action.kind === 'pick'
          ? { type: 'pick' as const, side: toSide, heroId: hero.id, position: toPosition }
          : { type: 'ban' as const, side: toSide, heroId: hero.id };
      if (apply(cmCommand)) {
        notify(
          `${hero.name} ${action.kind === 'ban' ? 'banned' : 'picked'} for ${sideLabel}.`,
          action.kind === 'ban' ? 'info' : 'success',
        );
      }
      return;
    }

    const existing = state[toSide].picks.find((pick) => pick?.position === toPosition);
    if (existing) {
      if (existing.heroId === hero.id) {
        notify(`${hero.name} already occupies ${POSITION_LABELS[toPosition]}.`, 'info');
        return;
      }
      if (apply({ type: 'replace', side: toSide, heroId: existing.heroId, newHeroId: hero.id })) {
        notify(`${hero.name} replaces previous hero at ${sideLabel} ${POSITION_LABELS[toPosition]}.`, 'success');
      }
      return;
    }

    const usedSlot = state[toSide].picks.findIndex((pick) => pick === null);
    if (apply({ type: 'pick', side: toSide, heroId: hero.id, position: toPosition })) {
      notify(`${hero.name} joins ${sideLabel} at ${POSITION_LABELS[toPosition]}.`, 'success');
      if (state.mode === 'quick') {
        const upcoming = usedSlot >= 0 ? nextTarget(state, toSide, usedSlot, toPosition) : firstTarget(state, toSide);
        setTarget(upcoming);
        setAnalysisSide(upcoming?.side ?? toSide);
      } else {
        setAnalysisSide(toSide);
      }
    }
  };

  const handleMovePick = (fromSide: Side, fromPosition: Position, toSide: Side, toPosition: Position) => {
    if (fromSide === toSide && fromPosition === toPosition) return;
    if (apply({ type: 'movePick', fromSide, fromPosition, toSide, toPosition })) {
      const toLabel = toSide === 'radiant' ? 'Radiant' : 'Dire';
      notify(
        fromSide === toSide
          ? `${toLabel} lineup positions updated.`
          : `Updated Radiant and Dire lineups at ${POSITION_LABELS[toPosition]}.`,
        'info',
      );
    }
  };

  const turnText =
    state.mode === 'captains'
      ? action
        ? `${action.side === 'radiant' ? 'Radiant' : 'Dire'} on the clock · ${action.kind}`
        : 'Draft complete'
      : state.mode === 'quick'
        ? `${totalPicks} / 10 heroes placed`
        : `Your ${state.allPick.userSide === 'radiant' ? 'Radiant' : 'Dire'} picks · phase ${state.allPick.phase}`;

  const turnDetail =
    state.mode === 'captains'
      ? action
        ? `Turn ${state.cmTurn + 1} of 24 · first pick ${state.firstPick === 'radiant' ? 'Radiant' : 'Dire'}`
        : '24 of 24 actions recorded'
      : state.mode === 'quick'
        ? 'Both lineups are editable; positions can be swapped.'
        : 'Only revealed information is used.';

  return (
    <div className="lab" ref={labRootRef}>
      <SubpageHeader
        activeRoute="lab"
        className="subpage-header--lab"
        onHome={onHome}
        onOpenLab={() => {}}
        onOpenMeta={onOpenMeta}
        onOpenBlitz={onOpenBlitz}
        onOpenData={onOpenData}
        actions={
          <div className="lab-actions">
            <button type="button" className="icon-button" onClick={onOpenData} title="Data and method" aria-label="Data and method">
              <Icon name="info" size={17} />
            </button>
            <button type="button"
              ref={undoRef}
              className="icon-button"
              onClick={() => {
                if (apply({ type: 'undo' })) {
                  setTarget(null);
                  setRapTargetPos(null);
                  notify('Undid the last draft action.', 'info');
                  rescueHistoryFocus('undo');
                }
              }}
              disabled={!state.past.length}
              title="Undo (Ctrl+Z)"
              aria-label="Undo"
            >
              <Icon name="undo" size={17} />
            </button>
            <button type="button"
              ref={redoRef}
              className="icon-button"
              onClick={() => {
                if (apply({ type: 'redo' })) {
                  setTarget(null);
                  setRapTargetPos(null);
                  notify('Redid the draft action.', 'info');
                  rescueHistoryFocus('redo');
                }
              }}
              disabled={!state.future.length}
              title="Redo (Ctrl+Y / Ctrl+Shift+Z)"
              aria-label="Redo"
            >
              <Icon name="redo" size={17} />
            </button>
            <span className="lab-actions__divider" aria-hidden="true" />
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => setShareOpen(true)} aria-label="Share draft">
              <Icon name="share" size={15} />
              <span>Share</span>
            </button>
            <button type="button"
              className="icon-button"
              onClick={() => {
                if (
                  !hasBoardContent(state) &&
                  state.allPick.phase === 1 &&
                  state.allPick.userSide === 'radiant' &&
                  state.allPick.userPosition === 1
                ) {
                  notify('Nothing to reset — the draft is already empty.', 'info');
                  return;
                }
                if (apply({ type: 'reset' })) {
                  setTarget(null);
                  setAnalysisSide(state.mode === 'captains' ? state.firstPick : 'radiant');
                  setRapTarget('radiant');
                  setRapTargetPos(null);
                  setBanEntry(false);
                  setMobileTab('board');
                  notify('Draft reset. Undo restores the previous state.', 'info');
                }
              }}
              title="Reset draft"
              aria-label="Reset draft"
            >
              <Icon name="reset" size={17} />
            </button>
          </div>
        }
      />

      <div className="lab-status" ref={labStatusRef}>
        <div className="lab-status__left">
          <nav className="mode-tabs" role="group" aria-label="Draft mode">
            {MODES.map((mode) => (
              <button type="button"
                key={mode.id}
                aria-pressed={state.mode === mode.id}
                aria-label={mode.label}
                className={state.mode === mode.id ? 'is-active' : ''}
                onClick={() => changeMode(mode.id)}
              >
                <Icon name={mode.icon} size={14} />
                <span className="mode-tabs__full">{mode.label}</span>
                <span className="mode-tabs__short">{mode.short}</span>
              </button>
            ))}
          </nav>
          <span className="lab-status__divider" aria-hidden="true" />
          <div className="lab-status__turn">
            <span className={`status-pulse status-pulse--${state.mode === 'captains' && action ? action.side : 'neutral'}`} />
            <div>
              <strong>{turnText}</strong>
              <span>{turnDetail}</span>
            </div>
          </div>
        </div>
        <div className="lab-status__meta">
          {state.mode === 'allpick' ? (
            <>
              <label className="mini-select">
                <span>You are</span>
                <CustomSelect
                  ariaLabel="You are"
                  className="cselect--mini"
                  menuMinWidth={132}
                  value={state.allPick.userSide}
                  options={[
                    { value: 'radiant', label: 'Radiant', tone: 'radiant' },
                    { value: 'dire', label: 'Dire', tone: 'dire' },
                  ]}
                  onChange={(next) => {
                    const side = next as Side;
                    if (apply({ type: 'rapConfig', userSide: side })) {
                      setRapTarget(side);
                      setRapTargetPos(null);
                      setAnalysisSide(side);
                    }
                  }}
                />
              </label>
              <label className="mini-select">
                <span>Role</span>
                <CustomSelect
                  ariaLabel="Role"
                  className="cselect--mini"
                  menuMinWidth={168}
                  value={String(state.allPick.userPosition)}
                  options={[1, 2, 3, 4, 5].map((pos) => ({
                    value: String(pos),
                    label: `P${pos} · ${POSITION_LABELS[pos as Position]}`,
                  }))}
                  onChange={(next) =>
                    apply({ type: 'rapConfig', userPosition: Number(next) as Position })
                  }
                />
              </label>
              <button type="button"
                ref={recordBansRef}
                className={banEntry ? 'status-chip status-chip--button is-active' : 'status-chip status-chip--button'}
                aria-pressed={banEntry}
                onClick={() => {
                  setRapTargetPos(null);
                  setBanEntry((value) => !value);
                }}
                title={`Up to ${RAP_BAN_TOTAL} known bans can be recorded`}
              >
                <Icon name="ban" size={12} />
                {banEntry ? 'Recording bans' : 'Record bans'} · {state.allPick.bans.length}/{RAP_BAN_TOTAL}
              </button>
              {state.allPick.bans.length ? (
                <button type="button"
                  className="status-chip status-chip--button"
                  onClick={() => {
                    apply({ type: 'rapClearBans' });
                    // This button unmounts once bans are cleared.
                    window.requestAnimationFrame(() => {
                      if (document.activeElement === document.body) {
                        recordBansRef.current?.focus({ preventScroll: true });
                      }
                    });
                  }}
                >
                  Clear bans
                </button>
              ) : null}
            </>
          ) : null}
          {state.mode === 'quick' ? (
            <button type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => {
                if (totalPicks === 0) {
                  notify('Nothing to swap — both lineups are empty.', 'info');
                  return;
                }
                if (apply({ type: 'swapSides' })) {
                  const nextSide: Side = activeSide === 'radiant' ? 'dire' : 'radiant';
                  setAnalysisSide(nextSide);
                  setTarget((current) => (current ? { ...current, side: nextSide } : null));
                  notify('Radiant and Dire lineups swapped.', 'info');
                }
              }}
            >
              <Icon name="reset" size={14} />
              Swap sides
            </button>
          ) : null}
          <span
            className="status-chip status-chip--verified"
            title={`Rules and curated ability interactions are reviewed for ${DATASET.gamePatch} (${formatDate(DATASET.patchVerifiedAt)}).`}
          >
            <Icon name="check" size={12} />
            Mechanics {DATASET.gamePatch} verified
          </span>
          <button type="button"
            className="status-chip status-chip--button"
            onClick={onOpenData}
            title={`Matchup statistics were retrieved for ${DATASET.patch} and are a rolling sample, not patch-isolated. Open the dataset notes for scope and limitations.`}
          >
            <Icon name="chart" size={12} />
            Stats {DATASET.patch} rolling
            <span className="status-chip__more"> · not patch-isolated</span>
          </button>
          <span className="status-chip status-chip--dataset" title={`Dataset ${DATASET.id}`}>
            <Icon name="clock" size={12} />
            {formatDate(DATASET.generatedAt)}
          </span>
        </div>
      </div>

      <section
        className="mobile-strip"
        aria-label="Draft teams overview"
        data-visible={mobileTab === 'board' ? 'false' : 'true'}
      >
        {(['radiant', 'dire'] as const).map((side) => {
          const teamPicks = state[side].picks;
          const count = getTeamPicks(state, side).length;
          const focusedSide = mobileTab === 'analysis' ? analysisSide : activeSide;
          const isSelected = state.mode !== 'captains' ? focusedSide === side && !banEntry : analysisSide === side;
          return (
            <button
              key={side}
              type="button"
              className={`mobile-strip__team mobile-strip__team--${side}${isSelected ? ' is-active' : ''}`}
              aria-label={`Select ${side === 'radiant' ? 'Radiant' : 'Dire'} (${count} of 5)`}
              aria-pressed={isSelected}
              onClick={() => {
                if (state.mode === 'captains') {
                  setAnalysisSide(side);
                  return;
                }
                if (banEntry) setBanEntry(false);
                handleTargetSide(side);
              }}
            >
              <span className="mobile-strip__label">
                <Icon name={side} size={11} />
                <span>{side === 'radiant' ? 'Rad' : 'Dire'}</span>
                <b>{count}/5</b>
              </span>
              <span className="mobile-strip__pips" aria-hidden="true">
                {teamPicks.map((pick, slot) => {
                  const hero = pick ? HERO_BY_ID.get(pick.heroId) : null;
                  return hero ? (
                    <img key={slot} src={assetHref(hero.icon)} alt="" width="18" height="18" />
                  ) : (
                    <i key={slot} />
                  );
                })}
              </span>
            </button>
          );
        })}
      </section>

      {savedDraft ? (
        <div className="share-notice share-notice--saved" role="status">
          <Icon name="clock" size={15} />
          <div>
            <strong>A saved {savedDraft.label} draft is still on this device</strong>
            <span>
              {savedDraft.note ?? 'The Lab opens in Quick Draft by default. Restore it whenever you want to continue.'}
            </span>
          </div>
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            onClick={() => {
              onRestoreSaved?.();
              focusBoardTitle();
            }}
          >
            Restore
          </button>
          <button type="button"
            className="icon-button"
            onClick={() => {
              onDismissSaved?.();
              focusBoardTitle();
            }}
            aria-label={savedDraft.dismissLabel ?? 'Dismiss saved draft notice'}
          >
            <Icon name="close" size={14} />
          </button>
        </div>
      ) : null}

      {shareNotice.length ? (
        <div className="share-notice" role="status">
          <Icon name="share" size={15} />
          <div>
            <strong>Shared draft opened</strong>
            {shareNotice.map((line) => <span key={line}>{line}</span>)}
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={() => {
              onDismissShareNotice();
              focusBoardTitle();
            }}
            aria-label="Dismiss shared draft notice"
          >
            <Icon name="close" size={14} />
          </button>
        </div>
      ) : null}

      <main className="lab-layout" id="main" tabIndex={-1}>
        {/* Page title first in heading order; the board title below is a section heading. */}
        <h1 className="sr-only">Draft Lab</h1>
        <aside className="lab-col lab-col--picker" data-active={mobileTab === 'heroes'}>
          <HeroPicker
            state={state}
            activeSide={activeSide}
            context={context}
            targetPosition={pickerTargetPosition}
            replaceHeroId={state.mode === 'quick' ? targetPick?.heroId ?? null : null}
            targetLabel={targetLabel}
            targetDetail={targetDetail}
            focusSignal={focusSignal}
            onSelect={handleSelect}
            onTargetSide={state.mode === 'captains' || banEntry ? undefined : handleTargetSide}
          />
        </aside>

        <div className="lab-col lab-col--board" data-active={mobileTab === 'board'}>
          <DraftBoard
            state={state}
            activeTarget={state.mode === 'allpick' ? rapTargetPos : target}
            onFocusSlot={handleFocusSlot}
            onOpenPicker={openPickerForSide}
            onRemove={(side, heroId) => {
              const removed = state[side].picks.find((pick) => pick?.heroId === heroId);
              if (apply({ type: 'remove', side, heroId })) {
                if (target && target.side === side && state[side].picks[target.slot]?.heroId === heroId) {
                  setTarget(null);
                } else if (removed && target?.side === side && target.locked && target.position === removed.position) {
                  setTarget((curr) => (curr ? { ...curr, locked: false } : null));
                } else if (!target && state.mode === 'quick') {
                  setAnalysisSide(side);
                }
                notify('Hero removed from the lineup.', 'info');
              }
            }}
            onPosition={(side, heroId, nextPosition) => {
              apply({ type: 'assignPosition', side, heroId, position: nextPosition });
            }}
            onFitPositions={(side) => {
              if (apply({ type: 'fitPositions', side })) {
                notify(`${side === 'radiant' ? 'Radiant' : 'Dire'} roles matched to hero strengths.`, 'info');
              }
            }}
            onDropHero={handleDropHeroOnSlot}
            onMovePick={handleMovePick}
            onFirstPick={(side) => {
              if (apply({ type: 'setFirstPick', side })) notify(`First pick set to ${side === 'radiant' ? 'Radiant' : 'Dire'}.`, 'info');
            }}
            onRapPhase={(phase) => {
              apply({ type: 'rapConfig', phase });
            }}
          />
        </div>

        <aside className="lab-col lab-col--analysis" data-active={mobileTab === 'analysis'}>
          <AnalysisPanel
            state={state}
            side={analysisSide}
            onSideChange={(nextSide) => {
              setAnalysisSide(nextSide);
              if (state.mode === 'quick') setTarget(firstTarget(state, nextSide));
              else if (state.mode === 'allpick') {
                setRapTarget(nextSide);
                setRapTargetPos(null);
              }
            }}
            context={context}
            position={position}
            onPositionChange={setPosition}
            onPick={handleSelect}
            onBan={handleBan}
            onOpenData={onOpenData}
            banEntry={state.mode === 'allpick' && banEntry}
            replaceHeroId={
              state.mode === 'quick' && target && target.side === analysisSide
                ? targetPick?.heroId ?? null
                : null
            }
          />
        </aside>
      </main>

      <footer className="lab-footnote" aria-label="Draft Lab footer">
        <div className="lab-footnote__meta">
          <span>
            <Icon name="lock" size={13} />
            Runs in your browser; saved locally and shared via URL.
          </span>
          <span>
            Not affiliated with Valve · Data: OpenDota · Portraits: Valve · Mechanics {DATASET.gamePatch} · Stats {DATASET.patch} rolling ({DATASET.id}) · Not a win-probability model
          </span>
        </div>
        <div className="lab-footnote__bar">
          <div className="lab-footnote__links">
            <a href={routeHref('home')} onClick={(event) => interceptSpaClick(event, onHome)}>
              NaaB Smurf Home
            </a>
            {onOpenMeta ? (
              <a href={routeHref('meta')} onClick={(event) => interceptSpaClick(event, onOpenMeta)}>
                Meta Snapshot
              </a>
            ) : null}
            {onOpenBlitz ? (
              <a href={routeHref('blitz')} onClick={(event) => interceptSpaClick(event, onOpenBlitz)}>
                Draft Blitz
              </a>
            ) : null}
            <button type="button" onClick={onOpenData}>
              Data &amp; limits
            </button>
            <span>{copyrightLine()}</span>
            <span className="lab-footnote__powered">
              <span>Powered by</span>
              {isConfiguredUrl(SITE.parent.url) ? (
                <a
                  href={SITE.parent.url.trim()}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${SITE.parent.name} (opens in a new tab)`}
                >
                  {SITE.parent.name}
                </a>
              ) : (
                <strong>{SITE.parent.name}</strong>
              )}
            </span>
          </div>
          <SocialButtons links={SITE.socials} />
        </div>
      </footer>

      <nav className="mobile-tabs" aria-label="Draft Lab sections">
        {([
          ['board', 'Board', 'crosshair'],
          ['heroes', 'Heroes', 'search'],
          ['analysis', 'Analysis', 'chart'],
        ] as const).map(([id, label, icon]) => (
          <button type="button"
            key={id}
            className={mobileTab === id ? 'is-active' : ''}
            onClick={() => setMobileTab(id)}
            aria-pressed={mobileTab === id}
          >
            <Icon name={icon} size={18} />
            {label}
            {id === 'heroes' && state.mode === 'captains' && action ? (
              <span className={`mobile-tab-dot mobile-tab-dot--${action.kind}`} />
            ) : null}
          </button>
        ))}
      </nav>

      {shareOpen ? <ShareDialog state={state} onClose={() => setShareOpen(false)} notify={notify} /> : null}
    </div>
  );
}
