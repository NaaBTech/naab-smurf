import { useMemo } from 'react';
import { HERO_BY_ID, heroProfile } from '../data';
import {
  buildCmSequence,
  CM_TIMERS,
  RAP_ROUNDS,
  POSITION_LABELS,
  POSITION_SHORT,
  type RapRound,
} from '../domain/rules';
import { currentCmAction, getTeamBans, getTeamPicks, type DraftState } from '../domain/draft';
import type { AnalysisContext } from '../domain/analysis';
import { draftAdvantage } from '../domain/analysis';
import type { Hero, Position, Side } from '../domain/types';
import { AttributeBadge, FitLabel, SideBadge } from './Bits';
import { Icon } from './Icon';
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

export function DraftBoard({
  state,
  context,
  activeTarget,
  onFocusSlot,
  onOpenPicker,
  onRemove,
  onPosition,
  onFirstPick,
  onRapPhase,
  onOpenData,
}: {
  state: DraftState;
  context: AnalysisContext;
  activeTarget: Target | null;
  onFocusSlot: (side: Side, slot: number, position?: Position) => void;
  onOpenPicker: () => void;
  onRemove: (side: Side, heroId: number) => void;
  onPosition: (side: Side, heroId: number, position: Position) => void;
  onFirstPick: (side: Side) => void;
  onRapPhase: (phase: RapRound) => void;
  onOpenData: () => void;
}) {
  const action = currentCmAction(state);
  const advantage = useMemo(() => draftAdvantage(state, context), [state, context]);
  const advantageTotal = Math.max(1, advantage.radiant + advantage.dire);
  const radiantShare = (advantage.radiant / advantageTotal) * 100;
  const direShare = (advantage.dire / advantageTotal) * 100;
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

  const detail =
    state.mode === 'captains'
      ? action
        ? `${action.kind === 'pick' ? 'Pick' : 'Ban'} window · ${action.side === 'radiant' ? 'Radiant' : 'Dire'} owns the turn · First pick ${state.firstPick}.`
        : 'All 24 actions are recorded. Review the full read on the right.'
      : state.mode === 'quick'
        ? 'Choose a slot, then a hero. Positions are flexible and can be swapped at any time.'
        : 'Enter only picks that are visible to you. Hidden selections and random system bans are never simulated.';

  return (
    <section className="board" aria-label="Draft board">
      <header className="board__head">
        <div className="board__head-copy">
          <span className="eyebrow">{modeName}</span>
          <h1>{title}</h1>
          <p>{detail}</p>
        </div>
        <div className="board__turn">
          <span>{state.mode === 'captains' ? 'Turn' : state.mode === 'quick' ? 'Heroes' : 'Phase'}</span>
          <strong>
            {state.mode === 'captains'
              ? `${String(Math.min(state.cmTurn + (action ? 1 : 0), 24)).padStart(2, '0')} / 24`
              : state.mode === 'quick'
                ? `${totalPicks} / 10`
                : `${state.allPick.phase} / 3`}
          </strong>
        </div>
      </header>

      {state.mode === 'captains' ? (
        <div className="turn-rail" aria-label={`Draft sequence, ${state.cmTurn} of 24 complete`}>
          {sequence.map((entry, index) => {
            const done = index < state.cmTurn;
            const current = index === state.cmTurn;
            const logEntry = state.log[index];
            const hero = done && logEntry ? heroOf(logEntry.heroId) : null;
            return (
              <div
                key={index}
                className={`rail-step rail-step--${entry.side} rail-step--${entry.kind}${done ? ' is-done' : ''}${current ? ' is-current' : ''}`}
                title={`Turn ${index + 1}: ${entry.side === 'radiant' ? 'Radiant' : 'Dire'} ${entry.kind}${hero ? ` — ${hero.name}` : ''}`}
                aria-current={current ? 'step' : undefined}
              >
                <span>{index + 1}</span>
                {hero ? <img src={assetHref(hero.icon)} alt="" width="32" height="32" /> : <i>{entry.kind === 'pick' ? 'P' : 'B'}</i>}
              </div>
            );
          })}
        </div>
      ) : state.mode === 'allpick' ? (
        <div className="rap-phases" role="group" aria-label="Ranked All Pick reveal phase">
          {RAP_ROUNDS.map((round) => (
            <button
              key={round.round}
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
              className={state.firstPick === 'radiant' ? 'is-active is-radiant' : ''}
              onClick={() => onFirstPick('radiant')}
              aria-pressed={state.firstPick === 'radiant'}
            >
              Radiant
            </button>
            <button
              className={state.firstPick === 'dire' ? 'is-active is-dire' : ''}
              onClick={() => onFirstPick('dire')}
              aria-pressed={state.firstPick === 'dire'}
            >
              Dire
            </button>
          </div>
          <small>Turn order is mirrored for Dire first pick. {CM_TIMERS.pickSeconds}s picks · first ban {CM_TIMERS.firstPhaseBanSeconds}s.</small>
        </div>
      ) : state.mode === 'captains' ? (
        <div className="firstpick firstpick--locked">
          <span>
            <Icon name="clock" size={14} />
            First pick
          </span>
          <SideBadge side={state.firstPick} />
          <small>{CM_TIMERS.pickSeconds}s pick · {CM_TIMERS.otherBanSeconds}s ban · undo available</small>
        </div>
      ) : null}

      <div className="team-stack">
        <TeamPanel
          side="radiant"
          state={state}
          activeTarget={activeTarget}
          onFocusSlot={onFocusSlot}
          onOpenPicker={onOpenPicker}
          onRemove={onRemove}
          onPosition={onPosition}
        />
        <TeamPanel
          side="dire"
          state={state}
          activeTarget={activeTarget}
          onFocusSlot={onFocusSlot}
          onOpenPicker={onOpenPicker}
          onRemove={onRemove}
          onPosition={onPosition}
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

      <div className="advantage-card">
        <div className="advantage-card__head">
          <div>
            <span className="eyebrow">Draft Advantage</span>
            <strong>{advantage.complete ? advantage.label : 'Partial draft read'}</strong>
          </div>
          <button className="text-button" onClick={onOpenData}>
            How it works
          </button>
        </div>
        <div className="advantage-bar" role="img" aria-label={`Radiant ${advantage.radiant}, Dire ${advantage.dire}. ${advantage.note}`}>
          <span className="advantage-bar__radiant" style={{ width: `${radiantShare}%` }}>
            <b>{advantage.radiant}</b>
          </span>
          <span className="advantage-bar__dire" style={{ width: `${direShare}%` }}>
            <b>{advantage.dire}</b>
          </span>
        </div>
        <div className="advantage-card__labels">
          <span><i className="dot dot--radiant" />Radiant</span>
          <span>Dire<i className="dot dot--dire" /></span>
        </div>
        <p>{advantage.note}</p>
      </div>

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
  onFocusSlot,
  onOpenPicker,
  onRemove,
  onPosition,
}: {
  side: Side;
  state: DraftState;
  activeTarget: Target | null;
  onFocusSlot: (side: Side, slot: number, position?: Position) => void;
  onOpenPicker: () => void;
  onRemove: (side: Side, heroId: number) => void;
  onPosition: (side: Side, heroId: number, position: Position) => void;
}) {
  const team = state[side];
  const picks = getTeamPicks(state, side);
  const bans = getTeamBans(state, side).map((id) => heroOf(id)).filter((hero): hero is Hero => Boolean(hero));
  const byPosition = new Map<Position, { heroId: number; position: Position; slot: number }>();
  team.picks.forEach((pick, slot) => {
    if (pick) byPosition.set(pick.position, { ...pick, slot });
  });
  const isActive = (slot: number) => activeTarget?.side === side && activeTarget.slot === slot;

  return (
    <div className={`team team--${side}`}>
      <header className="team__head">
        <div>
          <SideBadge side={side} />
          <span className="team__count">{picks.length}/5</span>
        </div>
        <button className="text-button" onClick={onOpenPicker}>
          <Icon name="plus" size={14} />
          {state.mode === 'quick' ? 'Add hero' : 'Hero pool'}
        </button>
      </header>

      <div className="pick-list">
        {POSITIONS.map((position) => {
          const entry = byPosition.get(position);
          const hero = entry ? heroOf(entry.heroId) : null;
          if (!entry || !hero) {
            return (
              <button
                key={position}
                className={`pick-row pick-row--empty${isActive(position - 1) ? ' is-target' : ''}`}
                onClick={() => {
                  if (state.mode === 'quick') {
                    const empty = team.picks.findIndex((pick) => pick === null);
                    if (empty >= 0) onFocusSlot(side, empty, position);
                  } else onOpenPicker();
                }}
              >
                <span className="pick-pos">
                  <b>{POSITION_SHORT[position]}</b>
                  <small>{POSITION_LABELS[position].replace(' position', '')}</small>
                </span>
                <span className="pick-empty-label">
                  <Icon name="plus" size={14} />
                  Add {POSITION_LABELS[position].toLowerCase()}
                </span>
                <Icon name="chevronRight" size={14} />
              </button>
            );
          }
          const profile = heroProfile(hero);
          return (
            <div
              key={position}
              className={`pick-row pick-row--filled${isActive(entry.slot) ? ' is-target' : ''}`}
            >
              <span className="pick-pos">
                <b>{POSITION_SHORT[position]}</b>
                <small>{POSITION_LABELS[position].replace(' position', '')}</small>
              </span>
              <button
                className="pick-hero"
                onClick={() => onFocusSlot(side, entry.slot, position)}
                aria-label={`Target ${side} ${POSITION_LABELS[position]}: ${hero.name}`}
              >
                <img src={assetHref(hero.portrait)} alt="" width="256" height="144" loading="lazy" decoding="async" />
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
                  <select
                    value={position}
                    onChange={(event) => onPosition(side, hero.id, Number(event.target.value) as Position)}
                  >
                    {POSITIONS.map((pos) => (
                      <option key={pos} value={pos}>
                        P{pos} {profile.positions[pos] ? '·' : ''}
                      </option>
                    ))}
                  </select>
                </label>
                {state.mode !== 'captains' ? (
                  <button
                    className="icon-button"
                    onClick={() => onRemove(side, hero.id)}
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
