import { HERO_BY_ID, heroProfile } from '../data/heroes';
import {
  CM_SEQUENCE_LENGTH,
  POSITIONS,
  RAP_BAN_TOTAL,
  RAP_ROUNDS,
  buildCmSequence,
  isDraftMode,
  isPosition,
  isSide,
  otherSide,
  type CmAction,
  type RapRound,
} from './rules';
import type { ActionKind, DraftMode, Position, Side } from './types';

export interface DraftPick {
  heroId: number;
  position: Position;
}

export interface TeamState {
  /** Five slots in board order. Slots can be empty and positions are flexible. */
  picks: Array<DraftPick | null>;
  bans: number[];
}

export interface DraftLogEntry {
  side: Side;
  kind: ActionKind;
  heroId: number;
  position?: Position;
  turn?: number;
  phase?: string;
}

export interface AllPickState {
  phase: RapRound;
  userSide: Side;
  userPosition: Position;
  /** Bans are global in Ranked All Pick, not assigned to a side. */
  bans: number[];
}

export interface DraftState {
  version: 1;
  mode: DraftMode;
  firstPick: Side;
  radiant: TeamState;
  dire: TeamState;
  cmTurn: number;
  allPick: AllPickState;
  log: DraftLogEntry[];
  past: DraftCore[];
  future: DraftCore[];
}

export interface DraftCore {
  version: 1;
  mode: DraftMode;
  firstPick: Side;
  radiant: TeamState;
  dire: TeamState;
  cmTurn: number;
  allPick: AllPickState;
  log: DraftLogEntry[];
}

export type DraftCommand =
  | { type: 'pick'; side: Side; heroId: number; slot?: number; position?: Position }
  | { type: 'ban'; side: Side; heroId: number }
  | { type: 'remove'; side: Side; heroId: number }
  | { type: 'replace'; side: Side; heroId: number; newHeroId: number }
  | { type: 'movePick'; fromSide: Side; fromPosition: Position; toSide: Side; toPosition: Position }
  | { type: 'assignPosition'; side: Side; heroId: number; position: Position }
  | { type: 'fitPositions'; side: Side }
  | { type: 'swapSides' }
  | { type: 'setFirstPick'; side: Side }
  | { type: 'reset' }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'setMode'; mode: DraftMode }
  | { type: 'rapConfig'; phase?: RapRound; userSide?: Side; userPosition?: Position }
  | { type: 'rapBan'; heroId: number }
  | { type: 'rapClearBans' };

export interface CommandResult {
  state: DraftState;
  ok: boolean;
  error?: string;
}

const emptyTeam = (): TeamState => ({ picks: [null, null, null, null, null], bans: [] });
const emptyAllPick = (): AllPickState => ({
  phase: 1,
  userSide: 'radiant',
  userPosition: 1,
  bans: [],
});

export function createDraftState(mode: DraftMode = 'captains', firstPick: Side = 'radiant'): DraftState {
  if (!isDraftMode(mode)) throw new TypeError(`Invalid draft mode: ${mode}`);
  if (!isSide(firstPick)) throw new TypeError(`Invalid first-pick side: ${firstPick}`);
  return {
    version: 1,
    mode,
    firstPick,
    radiant: emptyTeam(),
    dire: emptyTeam(),
    cmTurn: 0,
    allPick: emptyAllPick(),
    log: [],
    past: [],
    future: [],
  };
}

export function getTeam(state: DraftState, side: Side): TeamState {
  // Fail closed: silently treating an invalid runtime side as Dire would
  // corrupt the board instead of surfacing the bad caller.
  if (!isSide(side)) throw new TypeError(`Invalid side: ${side}`);
  return side === 'radiant' ? state.radiant : state.dire;
}

export function getTeamPicks(state: DraftState, side: Side): Array<{ heroId: number; position: Position }> {
  return getTeam(state, side).picks.filter((pick): pick is DraftPick => pick !== null);
}

export function getTeamBans(state: DraftState, side: Side): number[] {
  return getTeam(state, side).bans;
}

export function allBans(state: DraftState): number[] {
  if (state.mode === 'allpick') return state.allPick.bans;
  return [...state.radiant.bans, ...state.dire.bans];
}

export function allPickedHeroIds(state: DraftState): number[] {
  return [...getTeamPicks(state, 'radiant'), ...getTeamPicks(state, 'dire')].map((pick) => pick.heroId);
}

export function unavailableHeroIds(state: DraftState): Set<number> {
  return new Set([...allPickedHeroIds(state), ...allBans(state)]);
}

export function cmActions(state: DraftState): CmAction[] {
  return buildCmSequence(state.firstPick);
}

export function currentCmAction(state: DraftState): CmAction | null {
  if (state.mode !== 'captains') return null;
  return cmActions(state)[state.cmTurn] ?? null;
}

export function cmComplete(state: DraftState): boolean {
  return state.mode === 'captains' && state.cmTurn >= CM_SEQUENCE_LENGTH;
}

export function isHeroAvailable(state: DraftState, heroId: number): boolean {
  return HERO_BY_ID.has(heroId) && !unavailableHeroIds(state).has(heroId);
}

export function cmHeroAllowed(heroId: number): boolean {
  const hero = HERO_BY_ID.get(heroId);
  return Boolean(hero?.cmEnabled);
}

export function nextEmptySlot(team: TeamState): number | null {
  const index = team.picks.findIndex((pick) => pick === null);
  return index === -1 ? null : index;
}

export function preferredPositionsFor(heroId: number): Position[] {
  const hero = HERO_BY_ID.get(heroId);
  if (!hero) return [];
  const profile = heroProfile(hero);
  return (Object.entries(profile.positions) as Array<[string, number]>)
    .filter(([, weight]) => weight > 0)
    .sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))
    .map(([position]) => Number(position) as Position);
}

/**
 * Exhaustively matches 1–5 picked heroes onto distinct P1–P5 positions to
 * maximize editorial role affinity, gently preferring existing assignments on ties.
 */
export function optimalPositionsForTeam(picks: DraftPick[]): Map<number, Position> {
  const out = new Map<number, Position>();
  if (picks.length === 0) return out;
  let bestScore = -1;
  let bestAssign: Position[] = picks.map((pick) => pick.position);
  const current: Position[] = [];
  const used = new Set<Position>();

  const search = (index: number, score: number) => {
    if (index === picks.length) {
      if (score > bestScore + 1e-6) {
        bestScore = score;
        bestAssign = [...current];
      }
      return;
    }
    const pick = picks[index];
    const hero = HERO_BY_ID.get(pick.heroId);
    const weights = hero ? heroProfile(hero).positions : {};
    for (const pos of POSITIONS) {
      if (used.has(pos)) continue;
      const affinity = weights[pos] ?? 0;
      const stabilityBonus = pos === pick.position ? 0.02 : 0;
      used.add(pos);
      current.push(pos);
      search(index + 1, score + affinity + stabilityBonus);
      current.pop();
      used.delete(pos);
    }
  };

  search(0, 0);
  picks.forEach((pick, idx) => out.set(pick.heroId, bestAssign[idx]));
  return out;
}

export function defaultPositionFor(heroId: number, team: TeamState): Position {
  const used = new Set(team.picks.filter(Boolean).map((pick) => pick!.position));
  const preferences = preferredPositionsFor(heroId);
  return (
    preferences.find((position) => !used.has(position)) ??
    POSITIONS.find((position) => !used.has(position)) ??
    (1 as Position)
  );
}

export function rapMaxPerTeam(phase: RapRound): number {
  return RAP_ROUNDS.filter((entry) => entry.round <= phase).reduce((sum, entry) => sum + entry.perTeam, 0);
}

export function commandError(state: DraftState, command: DraftCommand): string | null {
  // Runtime enum guards: side/mode are compile-time unions, but a cast caller
  // must not smuggle an invalid value past the domain boundary (getTeam would
  // otherwise silently treat it as Dire and commit a corrupt log entry).
  switch (command.type) {
    case 'pick':
    case 'ban':
    case 'remove':
    case 'replace':
    case 'assignPosition':
    case 'fitPositions':
    case 'setFirstPick':
      if (!isSide(command.side)) return 'Invalid side.';
      break;
    case 'movePick':
      if (!isSide(command.fromSide) || !isSide(command.toSide)) return 'Invalid side.';
      break;
    case 'setMode':
      if (!isDraftMode(command.mode)) return 'Invalid mode.';
      break;
    case 'rapConfig':
      if (command.userSide !== undefined && !isSide(command.userSide)) return 'Invalid side.';
      break;
    default:
      break;
  }
  switch (command.type) {
    case 'pick': {
      const hero = HERO_BY_ID.get(command.heroId);
      if (!hero) return 'Unknown hero.';
      if (command.position !== undefined && !isPosition(command.position)) return 'Invalid position.';
      if (unavailableHeroIds(state).has(command.heroId)) return `${hero.name} is already picked or banned.`;
      // Slot is validated in every mode: an out-of-range slot would corrupt the
      // fixed five-slot lineup array, and an occupied slot must never be
      // silently overwritten outside Quick Draft's explicit replace flow.
      if (command.slot !== undefined) {
        if (!Number.isInteger(command.slot) || command.slot < 0 || command.slot > 4) return 'Invalid lineup slot.';
        if (getTeam(state, command.side).picks[command.slot]) return 'That lineup slot is already occupied.';
      }
      if (state.mode === 'captains') {
        if (!hero.cmEnabled) return `${hero.name} is not available in the Captains Mode pool.`;
        const action = currentCmAction(state);
        if (!action) return 'The draft is complete.';
        if (action.kind !== 'pick') return `Turn ${action.turn} is a ban turn.`;
        if (action.side !== command.side) return `It is ${action.side === 'radiant' ? 'Radiant' : 'Dire'}'s turn to pick.`;
        if (getTeamPicks(state, command.side).length >= 5) return 'That team already has five picks.';
      }
      if (state.mode === 'quick') {
        if (getTeamPicks(state, command.side).length >= 5) return 'That team already has five picks.';
      }
      if (state.mode === 'allpick') {
        const max = rapMaxPerTeam(state.allPick.phase);
        if (getTeamPicks(state, command.side).length >= max) {
          return `Ranked All Pick phase ${state.allPick.phase} allows ${max} revealed picks per team. Advance the phase after the round is revealed.`;
        }
      }
      return null;
    }
    case 'ban': {
      if (state.mode !== 'captains') return 'Bans are only available in Captains Mode; Ranked All Pick bans are recorded as known system bans.';
      const hero = HERO_BY_ID.get(command.heroId);
      if (!hero) return 'Unknown hero.';
      if (!hero.cmEnabled) return `${hero.name} is not available in the Captains Mode pool.`;
      if (unavailableHeroIds(state).has(command.heroId)) return `${hero.name} is already picked or banned.`;
      const action = currentCmAction(state);
      if (!action) return 'The draft is complete.';
      if (action.kind !== 'ban') return `Turn ${action.turn} is a pick turn.`;
      if (action.side !== command.side) return `It is ${action.side === 'radiant' ? 'Radiant' : 'Dire'}'s turn to ban.`;
      if (getTeamBans(state, command.side).length >= 7) return 'That team already has seven bans.';
      return null;
    }
    case 'remove': {
      if (state.mode === 'captains') return 'Captains Mode picks cannot be removed directly. Use Undo.';
      const team = getTeam(state, command.side);
      if (!team.picks.some((pick) => pick?.heroId === command.heroId)) return 'That hero is not on this side.';
      return null;
    }
    case 'replace': {
      if (state.mode === 'captains') return 'Captains Mode picks cannot be replaced directly. Use Undo.';
      const team = getTeam(state, command.side);
      const existing = team.picks.find((pick) => pick?.heroId === command.heroId);
      if (!existing) return 'That hero is not on this side.';
      if (!HERO_BY_ID.has(command.newHeroId)) return 'Unknown replacement hero.';
      if (unavailableHeroIds(state).has(command.newHeroId)) return 'The replacement hero is already picked or banned.';
      return null;
    }
    case 'assignPosition': {
      if (!isPosition(command.position)) return 'Invalid position.';
      const team = getTeam(state, command.side);
      if (!team.picks.some((pick) => pick?.heroId === command.heroId)) return 'That hero is not on this side.';
      return null;
    }
    case 'movePick': {
      if (!isPosition(command.fromPosition) || !isPosition(command.toPosition)) return 'Invalid position.';
      const fromTeam = getTeam(state, command.fromSide);
      if (!fromTeam.picks.some((pick) => pick?.position === command.fromPosition)) return 'That lineup slot is empty.';
      if (command.fromSide !== command.toSide) {
        if (state.mode === 'captains') return 'Captains Mode picks cannot be moved to the other team.';
        const toTeam = getTeam(state, command.toSide);
        const targetOccupied = toTeam.picks.some((pick) => pick?.position === command.toPosition);
        if (!targetOccupied) {
          if (state.mode === 'quick' && getTeamPicks(state, command.toSide).length >= 5) {
            return 'That team already has five picks.';
          }
          if (state.mode === 'allpick') {
            const max = rapMaxPerTeam(state.allPick.phase);
            if (getTeamPicks(state, command.toSide).length >= max) {
              return `Ranked All Pick phase ${state.allPick.phase} allows ${max} revealed picks per team. Advance the phase after the round is revealed.`;
            }
          }
        }
      }
      return null;
    }
    case 'fitPositions': {
      if (!getTeamPicks(state, command.side).length) return 'No heroes picked on this side yet.';
      return null;
    }
    case 'swapSides': {
      if (state.mode === 'captains' && state.cmTurn > 0) return 'Captains Mode sides cannot be swapped after the draft has started.';
      return null;
    }
    case 'setFirstPick': {
      if (state.mode === 'captains' && state.cmTurn > 0) return 'The first-pick side cannot change after the draft has started.';
      if (state.log.length > 0) return 'Reset the draft before changing the first-pick side.';
      return null;
    }
    case 'rapConfig': {
      if (state.mode !== 'allpick') return 'Ranked All Pick configuration is only available in that mode.';
      if (command.phase !== undefined) {
        if (![1, 2, 3].includes(command.phase)) return 'Invalid Ranked All Pick phase.';
        const max = rapMaxPerTeam(command.phase);
        if (getTeamPicks(state, 'radiant').length > max || getTeamPicks(state, 'dire').length > max) {
          return 'Remove picks before moving to an earlier phase.';
        }
      }
      if (command.userPosition !== undefined && !isPosition(command.userPosition)) return 'Invalid position.';
      return null;
    }
    case 'rapBan': {
      if (state.mode !== 'allpick') return 'Known bans are only entered in Ranked All Pick.';
      if (state.allPick.bans.includes(command.heroId)) return 'That hero is already recorded as banned.';
      if (state.allPick.bans.length >= RAP_BAN_TOTAL) return 'All 16 known bans are already recorded.';
      if (allPickedHeroIds(state).includes(command.heroId)) return 'That hero is already revealed as a pick.';
      if (!HERO_BY_ID.has(command.heroId)) return 'Unknown hero.';
      return null;
    }
    case 'rapClearBans': {
      if (state.mode !== 'allpick') return 'Known bans are only entered in Ranked All Pick.';
      return null;
    }
    case 'undo':
      return state.past.length ? null : 'Nothing to undo.';
    case 'redo':
      return state.future.length ? null : 'Nothing to redo.';
    case 'reset':
    case 'setMode':
      return null;
    default:
      return 'Unknown command.';
  }
}

function snapshot(state: DraftState): DraftCore {
  return {
    version: 1,
    mode: state.mode,
    firstPick: state.firstPick,
    radiant: cloneTeam(state.radiant),
    dire: cloneTeam(state.dire),
    cmTurn: state.cmTurn,
    allPick: { ...state.allPick, bans: [...state.allPick.bans] },
    log: state.log.map((entry) => ({ ...entry })),
  };
}

function cloneTeam(team: TeamState): TeamState {
  return {
    picks: team.picks.map((pick) => (pick ? { ...pick } : null)),
    bans: [...team.bans],
  };
}

function fromSnapshot(core: DraftCore, past: DraftCore[] = [], future: DraftCore[] = []): DraftState {
  return {
    ...core,
    radiant: cloneTeam(core.radiant),
    dire: cloneTeam(core.dire),
    allPick: { ...core.allPick, bans: [...core.allPick.bans] },
    log: core.log.map((entry) => ({ ...entry })),
    past,
    future,
  };
}

function commit(state: DraftState, next: DraftState): DraftState {
  const history = [...state.past, snapshot(state)].slice(-100);
  return { ...next, past: history, future: [] };
}

function addPick(
  state: DraftState,
  side: Side,
  heroId: number,
  slot?: number,
  position?: Position,
): DraftState {
  const team = cloneTeam(getTeam(state, side));
  let targetSlot = slot;
  if (targetSlot === undefined) {
    const empty = nextEmptySlot(team);
    if (empty === null) return state;
    targetSlot = empty;
  }
  const requested = position ?? (state.mode === 'quick' ? ((targetSlot + 1) as Position) : defaultPositionFor(heroId, team));
  // The board shows one hero per position. If a caller asks for an occupied
  // position (an API caller, or All Pick reusing the player's role), fall back
  // to the hero's best free position instead of creating an invisible duplicate.
  const assigned = team.picks.some((pick) => pick?.position === requested)
    ? defaultPositionFor(heroId, team)
    : requested;
  team.picks[targetSlot] = { heroId, position: assigned };
  const next: DraftState = {
    ...state,
    radiant: side === 'radiant' ? team : cloneTeam(state.radiant),
    dire: side === 'dire' ? team : cloneTeam(state.dire),
    log: [
      ...state.log,
      {
        side,
        kind: 'pick',
        heroId,
        position: assigned,
        turn: state.mode === 'captains' ? state.cmTurn + 1 : undefined,
        phase: state.mode === 'captains' ? currentCmAction(state)?.phase : undefined,
      },
    ],
  };
  if (state.mode === 'captains') next.cmTurn = state.cmTurn + 1;
  return commit(state, next);
}

function addBan(state: DraftState, side: Side, heroId: number): DraftState {
  const team = cloneTeam(getTeam(state, side));
  team.bans.push(heroId);
  const next: DraftState = {
    ...state,
    radiant: side === 'radiant' ? team : cloneTeam(state.radiant),
    dire: side === 'dire' ? team : cloneTeam(state.dire),
    log: [
      ...state.log,
      {
        side,
        kind: 'ban',
        heroId,
        turn: state.cmTurn + 1,
        phase: currentCmAction(state)?.phase,
      },
    ],
  };
  if (state.mode === 'captains') next.cmTurn = state.cmTurn + 1;
  return commit(state, next);
}

export function executeCommand(state: DraftState, command: DraftCommand): CommandResult {
  const error = commandError(state, command);
  if (error) return { state, ok: false, error };
  switch (command.type) {
    case 'pick':
      return { state: addPick(state, command.side, command.heroId, command.slot, command.position), ok: true };
    case 'ban':
      return { state: addBan(state, command.side, command.heroId), ok: true };
    case 'remove': {
      const team = cloneTeam(getTeam(state, command.side));
      team.picks = team.picks.map((pick) => (pick?.heroId === command.heroId ? null : pick));
      return {
        state: commit(state, {
          ...state,
          radiant: command.side === 'radiant' ? team : cloneTeam(state.radiant),
          dire: command.side === 'dire' ? team : cloneTeam(state.dire),
          log: state.log.filter((entry) => !(entry.side === command.side && entry.heroId === command.heroId)),
        }),
        ok: true,
      };
    }
    case 'replace': {
      const team = cloneTeam(getTeam(state, command.side));
      const index = team.picks.findIndex((pick) => pick?.heroId === command.heroId);
      if (index === -1) return { state, ok: false, error: 'That hero is not on this side.' };
      const position = team.picks[index]!.position;
      team.picks[index] = { heroId: command.newHeroId, position };
      return {
        state: commit(state, {
          ...state,
          radiant: command.side === 'radiant' ? team : cloneTeam(state.radiant),
          dire: command.side === 'dire' ? team : cloneTeam(state.dire),
          log: state.log.map((entry) =>
            entry.side === command.side && entry.heroId === command.heroId && entry.kind === 'pick'
              ? { ...entry, heroId: command.newHeroId }
              : entry,
          ),
        }),
        ok: true,
      };
    }
    case 'assignPosition': {
      const team = cloneTeam(getTeam(state, command.side));
      const oldIndex = team.picks.findIndex((pick) => pick?.heroId === command.heroId);
      if (oldIndex === -1) return { state, ok: false, error: 'That hero is not on this side.' };
      const oldPosition = team.picks[oldIndex]!.position;
      if (oldPosition === command.position) return { state, ok: true };
      const occupiedIndex = team.picks.findIndex((pick) => pick && pick.position === command.position);
      const swappedHeroId = occupiedIndex !== -1 ? team.picks[occupiedIndex]!.heroId : null;
      if (occupiedIndex !== -1) {
        // Swap positions so the lineup remains a legal five-position board.
        team.picks[occupiedIndex] = { ...team.picks[occupiedIndex]!, position: oldPosition };
      }
      team.picks[oldIndex] = { ...team.picks[oldIndex]!, position: command.position };
      return {
        state: commit(state, {
          ...state,
          radiant: command.side === 'radiant' ? team : cloneTeam(state.radiant),
          dire: command.side === 'dire' ? team : cloneTeam(state.dire),
          log: state.log.map((entry) => {
            if (entry.side !== command.side || entry.kind !== 'pick') return entry;
            if (entry.heroId === command.heroId) return { ...entry, position: command.position };
            if (swappedHeroId !== null && entry.heroId === swappedHeroId) {
              return { ...entry, position: oldPosition };
            }
            return entry;
          }),
        }),
        ok: true,
      };
    }
    case 'movePick': {
      if (command.fromSide === command.toSide) {
        if (command.fromPosition === command.toPosition) return { state, ok: true };
        const source = getTeam(state, command.fromSide).picks.find((pick) => pick?.position === command.fromPosition);
        if (!source) return { state, ok: false, error: 'That lineup slot is empty.' };
        return executeCommand(state, {
          type: 'assignPosition',
          side: command.fromSide,
          heroId: source.heroId,
          position: command.toPosition,
        });
      }

      const radiant = cloneTeam(state.radiant);
      const dire = cloneTeam(state.dire);
      const fromTeam = command.fromSide === 'radiant' ? radiant : dire;
      const toTeam = command.toSide === 'radiant' ? radiant : dire;
      const fromIndex = fromTeam.picks.findIndex((pick) => pick?.position === command.fromPosition);
      if (fromIndex === -1) return { state, ok: false, error: 'That lineup slot is empty.' };
      const fromPick = fromTeam.picks[fromIndex]!;
      const toIndex = toTeam.picks.findIndex((pick) => pick?.position === command.toPosition);
      const toPick = toIndex !== -1 ? toTeam.picks[toIndex]! : null;

      if (toPick) {
        fromTeam.picks[fromIndex] = { heroId: toPick.heroId, position: command.fromPosition };
        toTeam.picks[toIndex] = { heroId: fromPick.heroId, position: command.toPosition };
      } else {
        const empty = nextEmptySlot(toTeam);
        if (empty === null) return { state, ok: false, error: 'That team already has five picks.' };
        fromTeam.picks[fromIndex] = null;
        toTeam.picks[empty] = { heroId: fromPick.heroId, position: command.toPosition };
      }

      return {
        state: commit(state, {
          ...state,
          radiant,
          dire,
          log: state.log.map((entry) => {
            if (entry.kind !== 'pick') return entry;
            if (entry.side === command.fromSide && entry.heroId === fromPick.heroId) {
              return { ...entry, side: command.toSide, position: command.toPosition };
            }
            if (toPick && entry.side === command.toSide && entry.heroId === toPick.heroId) {
              return { ...entry, side: command.fromSide, position: command.fromPosition };
            }
            return entry;
          }),
        }),
        ok: true,
      };
    }
    case 'fitPositions': {
      const team = cloneTeam(getTeam(state, command.side));
      const currentPicks = team.picks.filter((pick): pick is DraftPick => pick !== null);
      const optimal = optimalPositionsForTeam(currentPicks);
      const changed = currentPicks.some((pick) => optimal.get(pick.heroId) !== pick.position);
      if (!changed) return { state, ok: true };
      team.picks = team.picks.map((pick) =>
        pick ? { ...pick, position: optimal.get(pick.heroId) ?? pick.position } : null,
      );
      return {
        state: commit(state, {
          ...state,
          radiant: command.side === 'radiant' ? team : cloneTeam(state.radiant),
          dire: command.side === 'dire' ? team : cloneTeam(state.dire),
          log: state.log.map((entry) =>
            entry.side === command.side && entry.kind === 'pick'
              ? { ...entry, position: optimal.get(entry.heroId) ?? entry.position }
              : entry,
          ),
        }),
        ok: true,
      };
    }
    case 'swapSides': {
      const flip = (side: Side): Side => otherSide(side);
      return {
        state: commit(state, {
          ...state,
          firstPick: flip(state.firstPick),
          radiant: cloneTeam(state.dire),
          dire: cloneTeam(state.radiant),
          allPick: { ...state.allPick, userSide: flip(state.allPick.userSide) },
          log: state.log.map((entry) => ({ ...entry, side: flip(entry.side) })),
        }),
        ok: true,
      };
    }
    case 'setFirstPick':
      if (state.firstPick === command.side) return { state, ok: true };
      return {
        state: commit(state, { ...state, firstPick: command.side }),
        ok: true,
      };
    case 'reset':
      // Resetting a draft that has nothing beyond firstPick (which reset
      // preserves) changes nothing; committing would push a duplicate snapshot
      // and destroy the redo stack.
      if (!hasResettableContent(state)) return { state, ok: true };
      return {
        state: commit(state, {
          ...createDraftState(state.mode, state.firstPick),
          past: [],
          future: [],
        }),
        ok: true,
      };
    case 'undo': {
      if (!state.past.length) return { state, ok: false, error: 'Nothing to undo.' };
      const previous = state.past[state.past.length - 1];
      return {
        state: fromSnapshot(previous, state.past.slice(0, -1), [...state.future, snapshot(state)]),
        ok: true,
      };
    }
    case 'redo': {
      if (!state.future.length) return { state, ok: false, error: 'Nothing to redo.' };
      const next = state.future[state.future.length - 1];
      return {
        state: fromSnapshot(next, [...state.past, snapshot(state)], state.future.slice(0, -1)),
        ok: true,
      };
    }
    case 'setMode':
      if (command.mode === state.mode) return { state, ok: true };
      return {
        state: commit(state, createDraftState(command.mode, state.firstPick)),
        ok: true,
      };
    case 'rapConfig': {
      // Re-selecting the current phase/side/role is a no-op: committing it
      // would push a duplicate snapshot and destroy the redo stack.
      if (
        (command.phase ?? state.allPick.phase) === state.allPick.phase &&
        (command.userSide ?? state.allPick.userSide) === state.allPick.userSide &&
        (command.userPosition ?? state.allPick.userPosition) === state.allPick.userPosition
      ) {
        return { state, ok: true };
      }
      return {
        state: commit(state, {
          ...state,
          allPick: {
            ...state.allPick,
            phase: command.phase ?? state.allPick.phase,
            userSide: command.userSide ?? state.allPick.userSide,
            userPosition: command.userPosition ?? state.allPick.userPosition,
          },
        }),
        ok: true,
      };
    }
    case 'rapBan':
      return {
        state: commit(state, {
          ...state,
          allPick: { ...state.allPick, bans: [...state.allPick.bans, command.heroId] },
        }),
        ok: true,
      };
    case 'rapClearBans':
      if (state.allPick.bans.length === 0) return { state, ok: true };
      return {
        state: commit(state, { ...state, allPick: { ...state.allPick, bans: [] } }),
        ok: true,
      };
    default:
      return { state, ok: false, error: 'Unknown command.' };
  }
}

export function draftReducer(state: DraftState, command: DraftCommand): DraftState {
  return executeCommand(state, command).state;
}

export function exportDraftCore(state: DraftState): DraftCore {
  return snapshot(state);
}

function hasResettableContent(state: DraftState): boolean {
  return (
    state.radiant.picks.some(Boolean) ||
    state.dire.picks.some(Boolean) ||
    state.radiant.bans.length > 0 ||
    state.dire.bans.length > 0 ||
    state.allPick.bans.length > 0 ||
    state.cmTurn > 0 ||
    state.log.length > 0 ||
    state.allPick.phase !== 1 ||
    state.allPick.userSide !== 'radiant' ||
    state.allPick.userPosition !== 1
  );
}

/**
 * True once the draft holds at least one pick, ban, turn, log entry, or
 * non-default configuration beyond a blank board. A first-pick choice, RAP
 * phase, or declared RAP side/role is a real pre-draft decision, so
 * config-only drafts persist instead of being dropped on reload.
 */
export function hasDraftContent(state: DraftState): boolean {
  return hasResettableContent(state) || state.firstPick !== 'radiant';
}

/**
 * True only when heroes are actually on the board (picks, bans, recorded
 * turns or known All Pick bans). Configuration-only states (first-pick side,
 * RAP phase/side/role, mode) return false: persistence protection for a
 * saved draft must not lift on a config-only or no-op action, or autosave
 * would overwrite/delete the protected draft before any hero is placed.
 */
export function hasBoardContent(state: DraftState): boolean {
  return (
    state.radiant.picks.some(Boolean) ||
    state.dire.picks.some(Boolean) ||
    state.radiant.bans.length > 0 ||
    state.dire.bans.length > 0 ||
    state.allPick.bans.length > 0 ||
    state.cmTurn > 0 ||
    state.log.length > 0
  );
}

/** Validate untrusted share-link data without throwing. */
export function restoreDraftCore(input: unknown): DraftState | null {
  if (!input || typeof input !== 'object') return null;
  const raw = input as Partial<DraftCore>;
  if (raw.version !== 1) return null;
  if (raw.mode !== 'captains' && raw.mode !== 'quick' && raw.mode !== 'allpick') return null;
  if (raw.firstPick !== 'radiant' && raw.firstPick !== 'dire') return null;
  const allPickRaw = raw.allPick;
  if (!allPickRaw || ![1, 2, 3].includes(allPickRaw.phase)) return null;
  if (allPickRaw.userSide !== 'radiant' && allPickRaw.userSide !== 'dire') return null;
  if (!isPosition(allPickRaw.userPosition)) return null;
  const cleanBans =
    raw.mode === 'allpick' && Array.isArray(allPickRaw.bans)
      ? Array.from(new Set(allPickRaw.bans.filter((id) => HERO_BY_ID.has(id)))).slice(0, RAP_BAN_TOTAL)
      : [];
  const core: DraftCore = {
    version: 1,
    mode: raw.mode,
    firstPick: raw.firstPick,
    radiant: emptyTeam(),
    dire: emptyTeam(),
    cmTurn: 0,
    allPick: {
      // Outside All Pick these must be the defaults decodeDraft requires,
      // or a tampered/legacy save restores into a state whose own share
      // link is undecodable. userSide stays: swapSides flips it legitimately.
      phase: raw.mode === 'allpick' ? (allPickRaw.phase as RapRound) : 1,
      userSide: allPickRaw.userSide,
      userPosition: raw.mode === 'allpick' ? allPickRaw.userPosition : 1,
      bans: cleanBans,
    },
    log: [],
  };
  const log = Array.isArray(raw.log) ? raw.log : [];
  const seen = new Set<number>(core.allPick.bans);
  const sequence = buildCmSequence(core.firstPick);

  for (const entry of log) {
    if (!entry || (entry.kind !== 'pick' && entry.kind !== 'ban')) continue;
    if (entry.side !== 'radiant' && entry.side !== 'dire') continue;
    if (!HERO_BY_ID.has(entry.heroId) || seen.has(entry.heroId)) continue;
    const hero = HERO_BY_ID.get(entry.heroId)!;
    if (core.mode === 'captains') {
      const action = sequence[core.cmTurn];
      if (!action || action.side !== entry.side || action.kind !== entry.kind) continue;
      if (!hero.cmEnabled) continue;
    }
    if (core.mode === 'quick' && entry.kind !== 'pick') continue;
    if (core.mode === 'allpick' && entry.kind !== 'pick') continue;
    if (entry.kind === 'pick' && getTeamPicks(core as DraftState, entry.side).length >= (core.mode === 'allpick' ? rapMaxPerTeam(core.allPick.phase) : 5)) continue;
    const team = entry.side === 'radiant' ? core.radiant : core.dire;
    let assignedPosition: Position | undefined;
    if (entry.kind === 'pick') {
      const slot = nextEmptySlot(team);
      if (slot === null) continue;
      let position = isPosition(entry.position) ? entry.position : defaultPositionFor(entry.heroId, team);
      if (team.picks.some((pick) => pick?.position === position)) {
        position = defaultPositionFor(entry.heroId, team);
      }
      team.picks[slot] = { heroId: entry.heroId, position };
      assignedPosition = position;
    } else {
      if (team.bans.length >= 7) continue;
      team.bans.push(entry.heroId);
    }
    core.log.push({
      side: entry.side,
      kind: entry.kind,
      heroId: entry.heroId,
      position: assignedPosition,
      // Turn and phase are derived from the validated sequence, never trusted
      // from the payload, so a edited link cannot display a false record.
      turn: core.mode === 'captains' ? sequence[core.cmTurn].turn : undefined,
      phase: core.mode === 'captains' ? sequence[core.cmTurn].phase : undefined,
    });
    seen.add(entry.heroId);
    if (core.mode === 'captains') core.cmTurn += 1;
  }

  // A quick/allpick share without a log but with a valid team payload is
  // accepted for resilience; CM requires the action log to validate order.
  if (core.log.length === 0 && core.mode !== 'captains') {
    const maxPicks = core.mode === 'allpick' ? rapMaxPerTeam(core.allPick.phase) : 5;
    for (const side of ['radiant', 'dire'] as Side[]) {
      const teamRaw = side === 'radiant' ? raw.radiant : raw.dire;
      if (!teamRaw || !Array.isArray(teamRaw.picks)) continue;
      const team = side === 'radiant' ? core.radiant : core.dire;
      let placed = 0;
      for (let i = 0; i < 5 && placed < maxPicks; i += 1) {
        const pick = teamRaw.picks[i];
        if (!pick || !HERO_BY_ID.has(pick.heroId) || seen.has(pick.heroId)) continue;
        let position = isPosition(pick.position) ? pick.position : ((i + 1) as Position);
        if (team.picks.some((entry) => entry?.position === position)) {
          position = defaultPositionFor(pick.heroId, team);
        }
        team.picks[i] = { heroId: pick.heroId, position };
        seen.add(pick.heroId);
        placed += 1;
        // Synthesize the log entry for fallback-imported picks: without it the
        // next ordinary pick would export teams containing these heroes but a
        // log with only the newest pick, and the following restore would
        // replay that one-entry log and silently drop the imported lineup.
        core.log.push({ side, kind: 'pick', heroId: pick.heroId, position });
      }
      // Per-team bans are only legal in Captains Mode, which never reaches this
      // log-less fallback. Quick Draft has no ban command either, so team bans
      // in such a payload can only be tampering: drop them (matching the
      // allPick.bans handling above) instead of letting them block heroes.
    }
  }

  // Log replay fills slots in log order; the exported team arrays carry the
  // original slot indices. When both describe the same hero set, restore the
  // original slot placement so share/reload round-trips are slot-faithful.
  for (const side of ['radiant', 'dire'] as Side[]) {
    const teamRaw = side === 'radiant' ? raw.radiant : raw.dire;
    const rawPicks = (teamRaw as TeamState | undefined)?.picks;
    if (!Array.isArray(rawPicks) || rawPicks.length === 0) continue;
    const team = side === 'radiant' ? core.radiant : core.dire;
    const byHero = new Map<number, DraftPick>();
    for (const pick of team.picks) if (pick) byHero.set(pick.heroId, pick);
    const rawHeroIds = rawPicks
      .map((pick) => (pick && typeof pick === 'object' ? pick.heroId : undefined))
      .filter((id): id is number => typeof id === 'number' && byHero.has(id));
    if (rawHeroIds.length !== byHero.size) continue;
    const reordered: Array<DraftPick | null> = [null, null, null, null, null];
    rawPicks.forEach((rawPick, index) => {
      if (index > 4 || !rawPick || typeof rawPick !== 'object') return;
      const pick = byHero.get(rawPick.heroId);
      if (pick) {
        reordered[index] = pick;
        byHero.delete(rawPick.heroId);
      }
    });
    for (const pick of byHero.values()) {
      const empty = reordered.findIndex((slot) => slot === null);
      if (empty === -1) break;
      reordered[empty] = pick;
    }
    team.picks = reordered;
  }
  return fromSnapshot(core);
}

export function openPositions(state: DraftState, side: Side): Position[] {
  const used = new Set(getTeamPicks(state, side).map((pick) => pick.position));
  return POSITIONS.filter((position) => !used.has(position));
}

