import type { ActionKind, Capability, DraftMode, HeroProfile, Position, Side } from './types';

export interface CmAction {
  turn: number;
  side: Side;
  kind: ActionKind;
  phase: string;
  phaseShort: 'Ban 1' | 'Pick 1' | 'Ban 2' | 'Pick 2' | 'Ban 3' | 'Pick 3';
}

export const CM_SEQUENCE_VERSION = 'cm-7.40+';

/**
 * Captains Mode order as played in 7.40 and later, including 7.42a.
 * Structure: 7 bans each, 1-3-1 picks for both — 24 actions total.
 *
 * Ban phase 1 (turns 1-7): first, first, second, second, first, second, second.
 * Ban phase 2 (10-12): first, first, second.
 * Ban phase 3 (19-22): first, second, first, second.
 *
 * The 7.34 rework introduced the 3-2-2 / 4-1-2 ban split and the 1-3-1 pick
 * split; patch 7.40 changed the third ban phase from first-second-second-first
 * to alternating first-second-first-second. This table is the 7.40+ order.
 *
 * Sources cross-checked: Valve 7.34 patch notes (the rework), Liquipedia Game
 * Modes ban/pick tables, and the draft-format reference encoded in public
 * professional draft datasets (cm24_7.40 order).
 */
const FIRST_PICK_PATTERN: ReadonlyArray<{ side: 'first' | 'second'; kind: ActionKind }> = [
  { side: 'first', kind: 'ban' }, // 1
  { side: 'first', kind: 'ban' }, // 2
  { side: 'second', kind: 'ban' }, // 3
  { side: 'second', kind: 'ban' }, // 4
  { side: 'first', kind: 'ban' }, // 5
  { side: 'second', kind: 'ban' }, // 6
  { side: 'second', kind: 'ban' }, // 7
  { side: 'first', kind: 'pick' }, // 8
  { side: 'second', kind: 'pick' }, // 9
  { side: 'first', kind: 'ban' }, // 10
  { side: 'first', kind: 'ban' }, // 11
  { side: 'second', kind: 'ban' }, // 12
  { side: 'second', kind: 'pick' }, // 13
  { side: 'first', kind: 'pick' }, // 14
  { side: 'first', kind: 'pick' }, // 15
  { side: 'second', kind: 'pick' }, // 16
  { side: 'second', kind: 'pick' }, // 17
  { side: 'first', kind: 'pick' }, // 18
  { side: 'first', kind: 'ban' }, // 19
  { side: 'second', kind: 'ban' }, // 20
  { side: 'first', kind: 'ban' }, // 21
  { side: 'second', kind: 'ban' }, // 22
  { side: 'first', kind: 'pick' }, // 23
  { side: 'second', kind: 'pick' }, // 24
];

const PHASE_BY_TURN: Record<number, { phase: string; phaseShort: CmAction['phaseShort'] }> = {
  1: { phase: 'Ban Phase 1', phaseShort: 'Ban 1' },
  2: { phase: 'Ban Phase 1', phaseShort: 'Ban 1' },
  3: { phase: 'Ban Phase 1', phaseShort: 'Ban 1' },
  4: { phase: 'Ban Phase 1', phaseShort: 'Ban 1' },
  5: { phase: 'Ban Phase 1', phaseShort: 'Ban 1' },
  6: { phase: 'Ban Phase 1', phaseShort: 'Ban 1' },
  7: { phase: 'Ban Phase 1', phaseShort: 'Ban 1' },
  8: { phase: 'Pick Phase 1', phaseShort: 'Pick 1' },
  9: { phase: 'Pick Phase 1', phaseShort: 'Pick 1' },
  10: { phase: 'Ban Phase 2', phaseShort: 'Ban 2' },
  11: { phase: 'Ban Phase 2', phaseShort: 'Ban 2' },
  12: { phase: 'Ban Phase 2', phaseShort: 'Ban 2' },
  13: { phase: 'Pick Phase 2', phaseShort: 'Pick 2' },
  14: { phase: 'Pick Phase 2', phaseShort: 'Pick 2' },
  15: { phase: 'Pick Phase 2', phaseShort: 'Pick 2' },
  16: { phase: 'Pick Phase 2', phaseShort: 'Pick 2' },
  17: { phase: 'Pick Phase 2', phaseShort: 'Pick 2' },
  18: { phase: 'Pick Phase 2', phaseShort: 'Pick 2' },
  19: { phase: 'Ban Phase 3', phaseShort: 'Ban 3' },
  20: { phase: 'Ban Phase 3', phaseShort: 'Ban 3' },
  21: { phase: 'Ban Phase 3', phaseShort: 'Ban 3' },
  22: { phase: 'Ban Phase 3', phaseShort: 'Ban 3' },
  23: { phase: 'Pick Phase 3', phaseShort: 'Pick 3' },
  24: { phase: 'Pick Phase 3', phaseShort: 'Pick 3' },
};

export function otherSide(side: Side): Side {
  if (!isSide(side)) throw new TypeError(`Invalid side: ${side}`);
  return side === 'radiant' ? 'dire' : 'radiant';
}

export function buildCmSequence(firstPickSide: Side): CmAction[] {
  if (!isSide(firstPickSide)) throw new TypeError(`Invalid first-pick side: ${firstPickSide}`);
  const map: Record<'first' | 'second', Side> = {
    first: firstPickSide,
    second: otherSide(firstPickSide),
  };
  return FIRST_PICK_PATTERN.map((entry, index) => ({
    turn: index + 1,
    side: map[entry.side],
    kind: entry.kind,
    ...PHASE_BY_TURN[index + 1],
  }));
}

export const CM_SEQUENCE_LENGTH = FIRST_PICK_PATTERN.length;

export const POSITION_LABELS: Record<Position, string> = {
  1: 'Carry',
  2: 'Mid',
  3: 'Offlane',
  4: 'Soft Support',
  5: 'Hard Support',
};

export const POSITION_SHORT: Record<Position, string> = {
  1: 'P1',
  2: 'P2',
  3: 'P3',
  4: 'P4',
  5: 'P5',
};

export const POSITIONS: Position[] = [1, 2, 3, 4, 5];

export function isPosition(value: unknown): value is Position {
  return value === 1 || value === 2 || value === 3 || value === 4 || value === 5;
}

export function isSide(value: unknown): value is Side {
  return value === 'radiant' || value === 'dire';
}

export function isDraftMode(value: unknown): value is DraftMode {
  return value === 'captains' || value === 'quick' || value === 'allpick';
}

export const RAP_ROUNDS = [
  { round: 1, perTeam: 2, seconds: 25, note: 'Two players per team pick simultaneously; picks are hidden until the round ends.' },
  { round: 2, perTeam: 2, seconds: 25, note: 'Two more players per team pick simultaneously; the previous round is now revealed.' },
  { round: 3, perTeam: 1, seconds: 20, note: 'The final player per team picks; the last pick has the most information.' },
] as const;

export type RapRound = (typeof RAP_ROUNDS)[number]['round'];

export function rapRoundInfo(round: RapRound) {
  const found = RAP_ROUNDS.find((entry) => entry.round === round);
  if (!found) throw new RangeError(`Invalid Ranked All Pick round: ${round}`);
  return found;
}

export const RAP_BAN_TOTAL = 16;

export const CM_TIMERS = {
  firstPhaseBanSeconds: 15,
  otherBanSeconds: 30,
  pickSeconds: 30,
  reserveSeconds: 130,
} as const;

export type MechanicFilterId =
  | 'any'
  | 'disable'
  | 'bkbPierce'
  | 'silence'
  | 'break'
  | 'dispel'
  | 'antiHeal'
  | 'save'
  | 'initiation'
  | 'teamfight'
  | 'burst'
  | 'waveClear'
  | 'towerPressure'
  | 'roshan'
  | 'mobility'
  | 'illusions'
  | 'invisibility'
  | 'detection'
  | 'manaBurn';

export interface MechanicFilterOption {
  id: MechanicFilterId;
  label: string;
  keys: readonly Capability[];
}

export const MECHANIC_FILTERS: readonly MechanicFilterOption[] = [
  { id: 'any', label: 'All mechanics', keys: [] },
  { id: 'disable', label: 'Stun / Disable', keys: ['reliableDisable', 'softDisable'] },
  { id: 'bkbPierce', label: 'BKB-Piercing', keys: ['bkbPierce'] },
  { id: 'silence', label: 'Silence', keys: ['silence'] },
  { id: 'break', label: 'Break', keys: ['break'] },
  { id: 'dispel', label: 'Dispel', keys: ['dispel'] },
  { id: 'antiHeal', label: 'Anti-Heal', keys: ['antiHeal'] },
  { id: 'save', label: 'Save / Heal', keys: ['save', 'heal'] },
  { id: 'initiation', label: 'Initiation / Catch', keys: ['initiation', 'catch'] },
  { id: 'teamfight', label: 'Teamfight', keys: ['teamfight'] },
  { id: 'burst', label: 'Burst Damage', keys: ['burstMagic', 'burstPhysical'] },
  { id: 'waveClear', label: 'Wave Clear', keys: ['waveClear'] },
  { id: 'towerPressure', label: 'Tower / Push', keys: ['towerPressure', 'splitPush'] },
  { id: 'roshan', label: 'Roshan', keys: ['roshan'] },
  { id: 'mobility', label: 'Mobility / Global', keys: ['mobility', 'global'] },
  { id: 'illusions', label: 'Illusions / Summons', keys: ['illusions', 'summons'] },
  { id: 'invisibility', label: 'Invisibility', keys: ['invisibility'] },
  { id: 'detection', label: 'True Sight / Reveal', keys: ['detection'] },
  { id: 'manaBurn', label: 'Mana Burn', keys: ['manaBurn'] },
];

const MECHANIC_KEYS_BY_ID = new Map<MechanicFilterId, readonly Capability[]>(
  MECHANIC_FILTERS.map((option) => [option.id, option.keys]),
);

export function matchesMechanicFilter(profile: HeroProfile, filter: MechanicFilterId): boolean {
  if (filter === 'any') return true;
  const keys = MECHANIC_KEYS_BY_ID.get(filter);
  // Unknown filter ids (runtime casts) fail closed instead of matching everything.
  if (!keys) return false;
  if (keys.length === 0) return true;
  return profile.traits.some((trait) => keys.includes(trait.key));
}
