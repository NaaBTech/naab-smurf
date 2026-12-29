import { useEffect, useMemo, useRef, useState } from 'react';
import { HERO_BY_ID, heroProfile } from '../data';
import {
  buildCmSequence,
  CM_TIMERS,
  RAP_ROUNDS,
  POSITION_LABELS,
  POSITION_SHORT,
  type RapRound,
} from '../domain/rules';
import {
  currentCmAction,
  getTeamBans,
  getTeamPicks,
  optimalPositionsForTeam,
  type DraftPick,
  type DraftState,
} from '../domain/draft';
import type { Hero, Position, Side } from '../domain/types';
import { AttributeBadge, FitLabel, SideBadge } from './Bits';
import { CustomSelect } from './CustomSelect';
import { Icon } from './Icon';
import { readDraftDrag, writeDraftDrag } from '../lib/draftDrag';
import { assetHref } from '../lib/router';

interface Target {
  side: Side;
  slot?: number;
  position?: Position;
}

const POSITIONS: Position[] = [1, 2, 3, 4, 5];

function heroOf(id: number | null | undefined): Hero | null {
  return id ? HERO_BY_ID.get(id) ?? null : null;
}

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function cmTurnSeconds(phaseShort: string): number {
  if (phaseShort === 'Ban 1') return CM_TIMERS.firstPhaseBanSeconds;
  if (phaseShort.startsWith('Ban')) return CM_TIMERS.otherBanSeconds;
  return CM_TIMERS.pickSeconds;
}

export function DraftBoard({
  state,
  activeTarget,
  onFocusSlot,
  onOpenPicker,
  onRemove,
  onPosition,
  onFitPositions,
  onDropHero,
  onMovePick,
  onFirstPick,
  onRapPhase,
}: {
  state: DraftState;
  activeTarget: Target | null;
  onFocusSlot: (side: Side, slot?: number, position?: Position) => void;
  onOpenPicker: (side?: Side) => void;
  onRemove: (side: Side, heroId: number) => void;
  onPosition: (side: Side, heroId: number, position: Position) => void;
  onFitPositions?: (side: Side) => void;
  onDropHero?: (heroId: number, toSide: Side, toPosition: Position) => void;
  onMovePick?: (fromSide: Side, fromPosition: Position, toSide: Side, toPosition: Position) => void;
  onFirstPick: (side: Side) => void;
  onRapPhase: (phase: RapRound) => void;
}) {
  const action = currentCmAction(state);
  const [timerOn, setTimerOn] = useState(false);
  const [draggingPick, setDraggingPick] = useState<{ side: Side; position: Position } | null>(null);
  const [dropOver, setDropOver] = useState<{ side: Side; position: Position } | null>(null);
  const [swapSource, setSwapSource] = useState<{ side: Side; position: Position; heroId: number; heroName: string } | null>(
    null,
  );

  useEffect(() => {
    if (!swapSource) return;
    const stillPresent = state[swapSource.side].picks.some(
      (pick) => pick && pick.position === swapSource.position && pick.heroId === swapSource.heroId,
    );
    if (!stillPresent || !onMovePick) {
      setSwapSource(null);
    }
  }, [swapSource, state, onMovePick]);

  // Cancelling a swap (banner button or Escape) unmounts the banner; return
  // focus to the origin slot's swap button instead of dropping to <body>.
  const cancelSwapWithFocus = () => {
    const origin = swapSource;
    setSwapSource(null);
    if (origin) {
      window.requestAnimationFrame(() => {
        document
          .querySelector<HTMLElement>(`[data-swap-origin="${origin.side}-${origin.position}"]`)
          ?.focus({ preventScroll: true });
      });
    }
  };

  useEffect(() => {
    if (!swapSource) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      cancelSwapWithFocus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [swapSource]);
  const [clock, setClock] = useState<{ turn: number; radiant: number; dire: number }>({
    turn: CM_TIMERS.firstPhaseBanSeconds,
    radiant: CM_TIMERS.reserveSeconds,
    dire: CM_TIMERS.reserveSeconds,
  });

  // One-shot expiry announcement per turn: once turn + reserve both reach
  // zero the status text mounts once and the toggle shows an expired state.
  const [expiredTurn, setExpiredTurn] = useState<number | null>(null);
  useEffect(() => {
    if (
      timerOn &&
      state.mode === 'captains' &&
      action &&
      clock.turn === 0 &&
      clock[action.side] === 0 &&
      expiredTurn !== state.cmTurn
    ) {
      setExpiredTurn(state.cmTurn);
    }
  }, [timerOn, state.mode, state.cmTurn, action, clock, expiredTurn]);

  const actionPhase = action?.phaseShort ?? '';
  const actionSide = action?.side ?? null;

  useEffect(() => {
    const isFreshDraft = state.cmTurn === 0 && state.log.length === 0;
    setExpiredTurn(null);
    if (state.mode !== 'captains' || !actionSide || isFreshDraft) {
      setTimerOn(false);
      if (state.mode !== 'captains') return;
    }
    const freshTurn = actionPhase ? cmTurnSeconds(actionPhase) : 0;
    setClock((curr) => ({
      turn: freshTurn,
      radiant: isFreshDraft ? CM_TIMERS.reserveSeconds : curr.radiant,
      dire: isFreshDraft ? CM_TIMERS.reserveSeconds : curr.dire,
    }));
  }, [state.mode, state.cmTurn, state.log.length, actionPhase, actionSide]);

  // Wall-clock based: setInterval is throttled to ~1/min in background tabs,
  // so decrementing by 1 per tick would effectively pause the practice
  // clock. Charge the real elapsed seconds (turn first, then reserve).
  const lastTickRef = useRef<number | null>(null);
  useEffect(() => {
    if (!timerOn || state.mode !== 'captains' || !actionSide) {
      lastTickRef.current = null;
      return;
    }
    lastTickRef.current = Date.now();
    const interval = window.setInterval(() => {
      const now = Date.now();
      const elapsed = Math.floor((now - (lastTickRef.current ?? now)) / 1000);
      if (elapsed <= 0) return;
      lastTickRef.current = (lastTickRef.current ?? now) + elapsed * 1000;
      setClock((curr) => {
        const fromTurn = Math.min(curr.turn, elapsed);
        const fromReserve = Math.min(curr[actionSide], elapsed - fromTurn);
        if (fromTurn === 0 && fromReserve === 0) return curr;
        return {
          ...curr,
          turn: curr.turn - fromTurn,
          [actionSide]: curr[actionSide] - fromReserve,
        };
      });
    }, 250);
    return () => window.clearInterval(interval);
  }, [timerOn, state.mode, actionSide, state.cmTurn]);
  const sequence = useMemo(() => buildCmSequence(state.firstPick), [state.firstPick]);
  const totalPicks = getTeamPicks(state, 'radiant').length + getTeamPicks(state, 'dire').length;

  const modeName =
    state.mode === 'captains' ? 'Captains Mode' : state.mode === 'quick' ? 'Quick Draft' : 'Ranked All Pick';

  const title =
    state.mode === 'captains'
      ? action
        ? `Turn ${state.cmTurn + 1} · ${action.side === 'radiant' ? 'Radiant' : 'Dire'} ${action.kind}`
        : 'Draft complete.'
      : state.mode === 'quick'
        ? totalPicks === 10
          ? 'Both lineups are set.'
          : 'Build both sides.'
        : `Phase ${state.allPick.phase} · Revealed picks`;

  const timerExpired = timerOn && expiredTurn === state.cmTurn && state.mode === 'captains';
  const cmTimer = action ? (
    <div className={`cm-timer${timerExpired ? ' is-expired' : ''}`}>
      <button
        type="button"
        className={
          timerOn
            ? `status-chip status-chip--button is-active${timerExpired ? ' is-expired' : ''}`
            : 'status-chip status-chip--button'
        }
        onClick={() => setTimerOn((v) => !v)}
        aria-pressed={timerOn}
      >
        <Icon name="clock" size={12} />
        {timerOn ? `${formatClock(clock.turn)} · Res ${formatClock(clock[action.side])}` : 'Practice timer'}
      </button>
      {timerExpired ? (
        <span className="sr-only" role="status">
          Practice timer expired for this turn.
        </span>
      ) : null}
    </div>
  ) : null;

  return (
    <section className="board" aria-label="Draft board">
      <header className="board__head">
        <div className="board__head-copy">
          {/* LabPage provides the page <h1>; the board title is a section heading.
              tabIndex -1 makes it the focus rescue target after a mobile pick
              switches columns (the picker/analysis columns become display:none). */}
          <h2 id="board-title" tabIndex={-1}>{title}</h2>
        </div>
        <span className="board__mode-tag">{modeName}</span>
      </header>

      {state.mode === 'captains' ? (
        <div className="turn-rail" role="list" aria-label={`Draft sequence, ${state.cmTurn} of 24 complete`}>
          {sequence.map((entry, index) => {
            const done = index < state.cmTurn;
            const current = index === state.cmTurn;
            const logEntry = state.log[index];
            const hero = done && logEntry ? heroOf(logEntry.heroId) : null;
            return (
              <div
                key={index}
                role="listitem"
                className={`rail-step rail-step--${entry.side} rail-step--${entry.kind}${done ? ' is-done' : ''}${current ? ' is-current' : ''}`}
                title={`Turn ${index + 1}: ${entry.side === 'radiant' ? 'Radiant' : 'Dire'} ${entry.kind}${hero ? ` — ${hero.name}` : ''}`}
                aria-current={current ? 'step' : undefined}
              >
                <span>{index + 1}</span>
                {hero ? <img src={assetHref(hero.icon)} alt="" width="32" height="32" /> : <i>{entry.kind === 'pick' ? 'P' : 'B'}</i>}
                {hero ? <span className="sr-only">{hero.name}</span> : null}
              </div>
            );
          })}
        </div>
      ) : state.mode === 'allpick' ? (
        <div className="rap-phases" role="group" aria-label="Ranked All Pick reveal phase">
          {RAP_ROUNDS.map((round) => (
            <button
              key={round.round}
              type="button"
              className={state.allPick.phase === round.round ? 'is-active' : ''}
              onClick={() => onRapPhase(round.round)}
              aria-pressed={state.allPick.phase === round.round}
            >
              <span>Phase {round.round}</span>
              <strong>{round.perTeam} / team</strong>
            </button>
          ))}
        </div>
      ) : (
        <div className="quick-progress" aria-hidden="true">
          {Array.from({ length: 10 }).map((_, index) => (
            <i key={index} className={index < totalPicks ? 'is-on' : ''} />
          ))}
          <span>{totalPicks === 10 ? 'Lineups ready' : `${10 - totalPicks} slots open`}</span>
        </div>
      )}

      {state.mode === 'captains' && state.cmTurn === 0 ? (
        <div className="firstpick">
          <span>
            <Icon name="crosshair" size={14} />
            First pick
          </span>
          <div className="side-switch" role="group" aria-label="First pick side">
            <button
              type="button"
              className={state.firstPick === 'radiant' ? 'is-active is-radiant' : ''}
              onClick={() => {
                if (state.firstPick !== 'radiant') onFirstPick('radiant');
              }}
              aria-pressed={state.firstPick === 'radiant'}
            >
              Radiant
            </button>
            <button
              type="button"
              className={state.firstPick === 'dire' ? 'is-active is-dire' : ''}
              onClick={() => {
                if (state.firstPick !== 'dire') onFirstPick('dire');
              }}
              aria-pressed={state.firstPick === 'dire'}
            >
              Dire
            </button>
          </div>
          <small>Turn order is mirrored for Dire first pick. {CM_TIMERS.pickSeconds}s picks · first ban {CM_TIMERS.firstPhaseBanSeconds}s.</small>
          {cmTimer}
        </div>
      ) : state.mode === 'captains' ? (
        <div className="firstpick firstpick--locked">
          <span>
            <Icon name="clock" size={14} />
            First pick
          </span>
          <SideBadge side={state.firstPick} />
          {action ? (
            cmTimer
          ) : (
            <small>{CM_TIMERS.pickSeconds}s pick · {CM_TIMERS.otherBanSeconds}s ban · undo available</small>
          )}
        </div>
      ) : null}

      {swapSource ? (
        <div className="swap-banner" role="status">
          <span>
            <Icon name="swap" size={14} />
            Moving <strong>{swapSource.heroName}</strong> — tap any highlighted slot to{' '}
            {state.mode === 'captains' ? 'swap within this team' : 'move or swap'}.
          </span>
          <button type="button" className="btn btn--ghost btn--sm" onClick={cancelSwapWithFocus}>
            Cancel
          </button>
        </div>
      ) : null}

      <div className="team-stack">
        <TeamPanel
          side="radiant"
          state={state}
          activeTarget={activeTarget}
          draggingPick={draggingPick}
          dropOver={dropOver}
          swapSource={swapSource}
          onSelectSwapSource={(origin) => {
            setSwapSource((curr) =>
              curr && curr.side === origin.side && curr.position === origin.position ? null : origin,
            );
          }}
          onCancelSwap={() => setSwapSource(null)}
          onDragStartPick={setDraggingPick}
          onDragEndPick={() => {
            setDraggingPick(null);
            setDropOver(null);
          }}
          onDragOverSlot={(side, position) =>
            setDropOver((curr) =>
              curr && curr.side === side && curr.position === position ? curr : { side, position },
            )
          }
          onDragLeaveSlot={(side, position) =>
            setDropOver((curr) => (curr && curr.side === side && curr.position === position ? null : curr))
          }
          onDropSlot={(payload, toSide, toPosition) => {
            setDraggingPick(null);
            setDropOver(null);
            // An unparsed/foreign drop must not cancel an armed swap.
            if (!payload) return;
            setSwapSource(null);
            if (payload.kind === 'hero') onDropHero?.(payload.heroId, toSide, toPosition);
            else if (payload.kind === 'pick') onMovePick?.(payload.side, payload.position, toSide, toPosition);
          }}
          onMovePick={onMovePick}
          onFocusSlot={onFocusSlot}
          onOpenPicker={onOpenPicker}
          onRemove={onRemove}
          onPosition={onPosition}
          onFitPositions={onFitPositions}
        />
        <TeamPanel
          side="dire"
          state={state}
          activeTarget={activeTarget}
          draggingPick={draggingPick}
          dropOver={dropOver}
          swapSource={swapSource}
          onSelectSwapSource={(origin) => {
            setSwapSource((curr) =>
              curr && curr.side === origin.side && curr.position === origin.position ? null : origin,
            );
          }}
          onCancelSwap={() => setSwapSource(null)}
          onDragStartPick={setDraggingPick}
          onDragEndPick={() => {
            setDraggingPick(null);
            setDropOver(null);
          }}
          onDragOverSlot={(side, position) =>
            setDropOver((curr) =>
              curr && curr.side === side && curr.position === position ? curr : { side, position },
            )
          }
          onDragLeaveSlot={(side, position) =>
            setDropOver((curr) => (curr && curr.side === side && curr.position === position ? null : curr))
          }
          onDropSlot={(payload, toSide, toPosition) => {
            setDraggingPick(null);
            setDropOver(null);
            // An unparsed/foreign drop must not cancel an armed swap.
            if (!payload) return;
            setSwapSource(null);
            if (payload.kind === 'hero') onDropHero?.(payload.heroId, toSide, toPosition);
            else if (payload.kind === 'pick') onMovePick?.(payload.side, payload.position, toSide, toPosition);
          }}
          onMovePick={onMovePick}
          onFocusSlot={onFocusSlot}
          onOpenPicker={onOpenPicker}
          onRemove={onRemove}
          onPosition={onPosition}
          onFitPositions={onFitPositions}
        />
      </div>

      {state.mode === 'allpick' ? (
        <div className="known-bans">
          <div>
            <span className="eyebrow">Known bans</span>
            <p>{state.allPick.bans.length} of 16 recorded · optional system bans only</p>
          </div>
          <div className="known-bans__list">
            {state.allPick.bans.length ? (
              state.allPick.bans.map((id) => {
                const hero = heroOf(id);
                return hero ? (
                  <span key={id} className="ban-chip" title={`${hero.name} banned`}>
                    <img src={assetHref(hero.icon)} alt="" width="32" height="32" />
                    {hero.name}
                  </span>
                ) : null;
              })
            ) : (
              <span className="muted">None recorded</span>
            )}
          </div>
        </div>
      ) : null}

      <details className="draft-log">
        <summary>
          <span>
            <Icon name="layers" size={15} />
            Draft log
          </span>
          <span>{state.log.length} actions</span>
          <Icon name="chevronDown" size={15} />
        </summary>
        {state.log.length ? (
          <ol>
            {[...state.log].reverse().map((entry, index) => {
              const hero = heroOf(entry.heroId);
              if (!hero) return null;
              return (
                <li key={`${entry.heroId}-${state.log.length - index}`}>
                  <span className={`log-side log-side--${entry.side}`} />
                  <span className="log-action">
                    {entry.side === 'radiant' ? 'Radiant' : 'Dire'} {entry.kind}
                  </span>
                  <img src={assetHref(hero.icon)} alt="" width="32" height="32" />
                  <strong>{hero.name}</strong>
                  {entry.position ? <span className="log-pos">P{entry.position}</span> : null}
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="muted">The first pick or ban will appear here.</p>
        )}
      </details>
    </section>
  );
}

function TeamPanel({
  side,
  state,
  activeTarget,
  draggingPick,
  dropOver,
  swapSource,
  onSelectSwapSource,
  onCancelSwap,
  onDragStartPick,
  onDragEndPick,
  onDragOverSlot,
  onDragLeaveSlot,
  onDropSlot,
  onMovePick,
  onFocusSlot,
  onOpenPicker,
  onRemove,
  onPosition,
  onFitPositions,
}: {
  side: Side;
  state: DraftState;
  activeTarget: Target | null;
  draggingPick: { side: Side; position: Position } | null;
  dropOver: { side: Side; position: Position } | null;
  swapSource: { side: Side; position: Position; heroId: number; heroName: string } | null;
  onSelectSwapSource: (origin: { side: Side; position: Position; heroId: number; heroName: string }) => void;
  onCancelSwap: () => void;
  onDragStartPick: (origin: { side: Side; position: Position }) => void;
  onDragEndPick: () => void;
  onDragOverSlot: (side: Side, position: Position) => void;
  onDragLeaveSlot: (side: Side, position: Position) => void;
  onDropSlot: (payload: ReturnType<typeof readDraftDrag>, toSide: Side, toPosition: Position) => void;
  onMovePick?: (fromSide: Side, fromPosition: Position, toSide: Side, toPosition: Position) => void;
  onFocusSlot: (side: Side, slot?: number, position?: Position) => void;
  onOpenPicker: (side?: Side) => void;
  onRemove: (side: Side, heroId: number) => void;
  onPosition: (side: Side, heroId: number, position: Position) => void;
  onFitPositions?: (side: Side) => void;
}) {
  const team = state[side];
  const picks = getTeamPicks(state, side);
  const optimalPositions = useMemo(
    () => optimalPositionsForTeam(team.picks.filter((pick): pick is DraftPick => pick !== null)),
    [team.picks],
  );
  const canFitRoles =
    Boolean(onFitPositions) &&
    picks.some((pick) => optimalPositions.get(pick.heroId) !== pick.position);
  const bans = getTeamBans(state, side).map((id) => heroOf(id)).filter((hero): hero is Hero => Boolean(hero));
  const byPosition = new Map<Position, { heroId: number; position: Position; slot: number }>();
  team.picks.forEach((pick, slot) => {
    if (pick) byPosition.set(pick.position, { ...pick, slot });
  });
  const isActive = (slot: number) => activeTarget?.side === side && activeTarget.slot === slot;
  // A hero dragged from the picker during Captains Mode is only legal on the
  // acting side while a turn remains; other slots must not highlight as drop targets.
  const cmAction = currentCmAction(state);
  const heroDropBlocked = state.mode === 'captains' && (!cmAction || cmAction.side !== side);
  const targetIsEmpty =
    activeTarget?.side === side &&
    (activeTarget.slot === undefined ? activeTarget.position !== undefined : !team.picks[activeTarget.slot]);

  return (
    <div className={`team team--${side}`}>
      <header className="team__head">
        <div>
          <SideBadge side={side} />
          <span className="team__count">{picks.length}/5</span>
        </div>
        <div className="team__head-actions">
          {canFitRoles ? (
            <button
              type="button"
              className="text-button text-button--fit"
              onClick={() => {
                onFitPositions?.(side);
                // Fitting usually unmounts this button; land on the board title.
                window.requestAnimationFrame(() => {
                  if (!document.activeElement || document.activeElement === document.body) {
                    document.getElementById('board-title')?.focus({ preventScroll: true });
                  }
                });
              }}
              title="Match placed heroes on this side to their natural Dota 2 roles"
              aria-label={`Auto-fit ${side} roles`}
            >
              <Icon name="spark" size={13} />
              Fit roles
            </button>
          ) : null}
          <button
            type="button"
            className="text-button"
            onClick={() => onOpenPicker(side)}
            aria-label={state.mode === 'quick' ? `Add hero to ${side}` : `Open hero pool for ${side}`}
          >
            <Icon name="plus" size={14} />
            {state.mode === 'quick' ? 'Add hero' : 'Hero pool'}
          </button>
        </div>
      </header>

      <div className="pick-list">
        {POSITIONS.map((position) => {
          const entry = byPosition.get(position);
          const hero = entry ? heroOf(entry.heroId) : null;
          const isDropOver = dropOver?.side === side && dropOver.position === position;
          const isDraggingSource = draggingPick?.side === side && draggingPick.position === position;
          const isCrossTeamCmDrag = Boolean(draggingPick && state.mode === 'captains' && draggingPick.side !== side);
          const isSwapOrigin = swapSource?.side === side && swapSource.position === position;
          const canReceiveSwap = Boolean(
            swapSource &&
              onMovePick &&
              !isSwapOrigin &&
              (state.mode !== 'captains' || swapSource.side === side),
          );
          if (!entry || !hero) {
            return (
              <button
                key={position}
                type="button"
                data-slot-focus={`${side}-${position}`}
                className={`pick-row pick-row--empty${targetIsEmpty && activeTarget?.position === position ? ' is-target' : ''}${isDropOver ? ' is-drop-over' : ''}${canReceiveSwap ? ' is-swap-target' : ''}`}
                onDragOver={(event) => {
                  if (isCrossTeamCmDrag || (!draggingPick && heroDropBlocked)) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = draggingPick ? 'move' : 'copy';
                  onDragOverSlot(side, position);
                }}
                onDragLeave={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                    onDragLeaveSlot(side, position);
                  }
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  if (!draggingPick && heroDropBlocked) return;
                  onDropSlot(readDraftDrag(event.dataTransfer), side, position);
                }}
                onClick={() => {
                  if (canReceiveSwap && swapSource) {
                    onMovePick?.(swapSource.side, swapSource.position, side, position);
                    onCancelSwap();
                    return;
                  }
                  if (state.mode === 'quick') {
                    const empty = team.picks.findIndex((pick) => pick === null);
                    if (empty >= 0) onFocusSlot(side, empty, position);
                  } else if (state.mode === 'allpick') {
                    onFocusSlot(side, undefined, position);
                  } else {
                    onOpenPicker(side);
                  }
                }}
              >
                <span className="pick-pos">
                  <b>{POSITION_SHORT[position]}</b>
                  <small>{POSITION_LABELS[position].replace(' position', '')}</small>
                </span>
                <span className="pick-empty-label">
                  <Icon name={canReceiveSwap ? 'swap' : 'plus'} size={14} />
                  {canReceiveSwap && swapSource
                    ? `Move ${swapSource.heroName} here`
                    : `Add ${POSITION_LABELS[position].toLowerCase()}`}
                </span>
                <Icon name="chevronRight" size={14} />
              </button>
            );
          }
          const profile = heroProfile(hero);
          return (
            <div
              key={position}
              draggable={Boolean(onMovePick)}
              onDragStart={(event) => {
                // Drags that start on the row's own controls (remove, swap,
                // position select) are clicks on those controls, not row drags.
                const fromControl = (event.target as HTMLElement).closest(
                  'button:not(.pick-hero), select, input, a, textarea, label',
                );
                if (fromControl) {
                  event.preventDefault();
                  return;
                }
                writeDraftDrag(event.dataTransfer, { kind: 'pick', side, position, heroId: hero.id });
                onDragStartPick({ side, position });
              }}
              onDragEnd={onDragEndPick}
              onDragOver={(event) => {
                if (isDraggingSource || isCrossTeamCmDrag || (!draggingPick && heroDropBlocked)) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = draggingPick ? 'move' : 'copy';
                onDragOverSlot(side, position);
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                  onDragLeaveSlot(side, position);
                }
              }}
              onDrop={(event) => {
                event.preventDefault();
                if (!draggingPick && heroDropBlocked) return;
                onDropSlot(readDraftDrag(event.dataTransfer), side, position);
              }}
              className={`pick-row pick-row--filled${isActive(entry.slot) ? ' is-target' : ''}${isDropOver && !isDraggingSource ? ' is-drop-over' : ''}${isDraggingSource ? ' is-dragging' : ''}${isSwapOrigin ? ' is-swap-source' : ''}${canReceiveSwap ? ' is-swap-target' : ''}`}
            >
              <span className="pick-pos">
                <b>{POSITION_SHORT[position]}</b>
                <small>{POSITION_LABELS[position].replace(' position', '')}</small>
              </span>
              <button
                type="button"
                className="pick-hero"
                onClick={() => {
                  if (canReceiveSwap && swapSource) {
                    onMovePick?.(swapSource.side, swapSource.position, side, position);
                    onCancelSwap();
                    return;
                  }
                  onFocusSlot(side, entry.slot, position);
                }}
                aria-label={
                  canReceiveSwap && swapSource
                    ? `Swap ${swapSource.heroName} with ${hero.name}`
                    : `Target ${side} ${POSITION_LABELS[position]}: ${hero.name}`
                }
              >
                <img src={assetHref(hero.portrait)} alt="" width="256" height="144" loading="lazy" decoding="async" draggable={false} />
                <span>
                  <strong>{hero.name}</strong>
                  <span className="pick-hero__meta">
                    <AttributeBadge attr={hero.attr} compact />
                    <FitLabel hero={hero} position={position} />
                  </span>
                </span>
              </button>
              <div className="pick-controls">
                <label className="position-select" title="Change position">
                  <span className="sr-only">Position for {hero.name}</span>
                  <CustomSelect
                    ariaLabel={`Position for ${hero.name}`}
                    className="cselect--board"
                    align="right"
                    menuMinWidth={172}
                    value={String(position)}
                    options={POSITIONS.map((pos) => {
                      const weight = profile.positions[pos] ?? 0;
                      const shortMark = weight >= 0.9 ? ' ★' : weight >= 0.35 ? ' ·' : '';
                      const badge = weight >= 0.9 ? 'Natural ★' : weight >= 0.35 ? 'Viable' : undefined;
                      return {
                        value: String(pos),
                        label: `P${pos}${shortMark}`,
                        optionLabel: `P${pos} · ${POSITION_LABELS[pos]}`,
                        badge,
                      };
                    })}
                    onChange={(next) => onPosition(side, hero.id, Number(next) as Position)}
                  />
                </label>
                {onMovePick ? (
                  <button
                    type="button"
                    data-swap-origin={`${side}-${position}`}
                    className={`icon-button${isSwapOrigin ? ' is-swap-active' : ''}`}
                    onClick={() => {
                      if (isSwapOrigin) {
                        onCancelSwap();
                      } else if (canReceiveSwap && swapSource) {
                        onMovePick(swapSource.side, swapSource.position, side, position);
                        onCancelSwap();
                      } else {
                        onSelectSwapSource({ side, position, heroId: hero.id, heroName: hero.name });
                      }
                    }}
                    aria-label={
                      isSwapOrigin
                        ? `Cancel moving ${hero.name}`
                        : canReceiveSwap && swapSource
                          ? `Swap ${swapSource.heroName} with ${hero.name}`
                          : `Move or swap ${hero.name}`
                    }
                    aria-pressed={isSwapOrigin}
                    title={isSwapOrigin ? 'Cancel move/swap (Esc)' : 'Move or swap slot (drag or tap target slot)'}
                  >
                    <Icon name="swap" size={14} />
                  </button>
                ) : null}
                {state.mode !== 'captains' ? (
                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => {
                      onRemove(side, hero.id);
                      // The remove button unmounts with the filled row; move
                      // focus to the empty slot that replaces it.
                      window.requestAnimationFrame(() => {
                        if (document.activeElement !== document.body) return;
                        document
                          .querySelector<HTMLElement>(`[data-slot-focus="${side}-${position}"]`)
                          ?.focus({ preventScroll: true });
                      });
                    }}
                    aria-label={`Remove ${hero.name} from ${side}`}
                    title="Remove hero"
                  >
                    <Icon name="close" size={14} />
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>

      <div className="team-bans">
        <span className="team-bans__label">
          <Icon name="ban" size={13} />
          Bans {bans.length ? <b>{bans.length}</b> : null}
        </span>
        <div className="ban-list">
          {bans.length ? (
            bans.map((hero) => (
              <span key={hero.id} className="ban-portrait" title={`Banned: ${hero.name}`}>
                <img src={assetHref(hero.icon)} alt={hero.name} width="32" height="32" />
              </span>
            ))
          ) : (
            <span className="muted">No bans yet</span>
          )}
        </div>
      </div>
    </div>
  );
}
