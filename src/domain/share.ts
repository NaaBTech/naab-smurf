import { DATASET } from '../data/dataset';
import {
  exportDraftCore,
  getTeamPicks,
  restoreDraftCore,
  type DraftCore,
  type DraftLogEntry,
  type DraftState,
  type TeamState,
} from './draft';
import { isPosition } from './rules';
import type { Position, Side } from './types';

const SHARE_VERSION = 1;

type ModeCode = 'c' | 'q' | 'a';
type SideCode = 0 | 1;
type KindCode = 0 | 1;

interface CompactTeam {
  p: Array<[number, number] | 0>;
  b: number[];
}

interface CompactShare {
  v: 1;
  m: ModeCode;
  f: SideCode;
  r: CompactTeam;
  d: CompactTeam;
  t: number;
  ap: [number, SideCode, number, number[]];
  l: Array<[SideCode, KindCode, number, number?]>;
}

export interface DecodedShare {
  state: DraftState;
  datasetId: string;
  patch: string;
  warnings: string[];
}

function toMode(mode: DraftState['mode']): ModeCode {
  return mode === 'captains' ? 'c' : mode === 'quick' ? 'q' : 'a';
}
function fromMode(mode: ModeCode): DraftState['mode'] {
  return mode === 'c' ? 'captains' : mode === 'q' ? 'quick' : 'allpick';
}
function toSide(side: Side): SideCode {
  return side === 'radiant' ? 0 : 1;
}
function fromSide(side: SideCode): Side {
  return side === 0 ? 'radiant' : 'dire';
}
function compactTeam(team: TeamState): CompactTeam {
  return {
    p: team.picks.map((pick) => (pick ? [pick.heroId, pick.position] : 0)),
    b: [...team.bans],
  };
}
function expandTeam(team: CompactTeam): TeamState {
  return {
    picks: team.p.map((pick) => (pick ? { heroId: pick[0], position: pick[1] as Position } : null)),
    bans: [...team.b],
  };
}

function isModeCode(value: unknown): value is ModeCode {
  return value === 'c' || value === 'q' || value === 'a';
}
function isSideCode(value: unknown): value is SideCode {
  return value === 0 || value === 1;
}
function isKindCode(value: unknown): value is KindCode {
  return value === 0 || value === 1;
}
function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value);
}

/** Reject rather than coerce: a tampered link must not become a plausible draft. */
function parseTeam(input: unknown): CompactTeam | null {
  if (!input || typeof input !== 'object') return null;
  const team = input as { p?: unknown; b?: unknown };
  if (!Array.isArray(team.p) || team.p.length > 5 || !Array.isArray(team.b)) return null;
  const picks: CompactTeam['p'] = [];
  for (const entry of team.p) {
    if (entry === 0) {
      picks.push(0);
      continue;
    }
    if (!Array.isArray(entry) || entry.length !== 2) return null;
    const [heroId, position] = entry as [unknown, unknown];
    if (!isInteger(heroId) || heroId <= 0 || !isPosition(position)) return null;
    picks.push([heroId, position]);
  }
  const bans: number[] = [];
  for (const ban of team.b) {
    if (!isInteger(ban) || ban <= 0) return null;
    bans.push(ban);
  }
  if (bans.length > 7) return null;
  return { p: picks, b: bans };
}

function parseLog(input: unknown): DraftLogEntry[] | null {
  if (input === undefined) return [];
  if (!Array.isArray(input) || input.length > 24) return null;
  const log: DraftLogEntry[] = [];
  for (const entry of input) {
    if (!Array.isArray(entry) || entry.length < 3 || entry.length > 4) return null;
    const [side, kind, heroId, position] = entry as [unknown, unknown, unknown, unknown];
    if (!isSideCode(side) || !isKindCode(kind)) return null;
    if (!isInteger(heroId) || heroId <= 0) return null;
    if (position !== undefined && !isPosition(position)) return null;
    log.push({
      side: fromSide(side),
      kind: kind === 0 ? 'pick' : 'ban',
      heroId,
      position,
    });
  }
  return log;
}

function compactLog(entry: DraftLogEntry): [SideCode, KindCode, number, number?] {
  const base: [SideCode, KindCode, number, number?] = [
    toSide(entry.side),
    entry.kind === 'pick' ? 0 : 1,
    entry.heroId,
  ];
  if (entry.position) base.push(entry.position);
  return base;
}

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(value: string): string {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function encodeDraft(state: DraftState): string {
  const core = exportDraftCore(state);
  const compact: CompactShare = {
    v: SHARE_VERSION,
    m: toMode(core.mode),
    f: toSide(core.firstPick),
    r: compactTeam(core.radiant),
    d: compactTeam(core.dire),
    t: core.cmTurn,
    ap: [core.allPick.phase, toSide(core.allPick.userSide), core.allPick.userPosition, [...core.allPick.bans]],
    l: core.log.map(compactLog),
  };
  return toBase64Url(JSON.stringify({ d: DATASET.id, p: DATASET.gamePatch, s: compact }));
}

export function decodeDraft(payload: string): DecodedShare | null {
  if (!payload || payload.length >= 12_000) return null;
  try {
    const envelope = JSON.parse(fromBase64Url(payload)) as { d?: unknown; p?: unknown; s?: unknown };
    if (!envelope || typeof envelope.d !== 'string' || typeof envelope.p !== 'string' || !envelope.s) return null;
    const compact = envelope.s as Partial<CompactShare>;
    if (compact.v !== SHARE_VERSION) return null;
    if (!isModeCode(compact.m) || !isSideCode(compact.f)) return null;
    if (!isInteger(compact.t) || compact.t < 0 || compact.t > 24) return null;
    const radiant = parseTeam(compact.r);
    const dire = parseTeam(compact.d);
    if (!radiant || !dire) return null;
    if (!Array.isArray(compact.ap) || compact.ap.length !== 4) return null;
    const [phase, userSide, userPosition, bans] = compact.ap as [unknown, unknown, unknown, unknown];
    if (phase !== 1 && phase !== 2 && phase !== 3) return null;
    if (!isSideCode(userSide) || !isPosition(userPosition)) return null;
    if (!Array.isArray(bans) || bans.length > 16) return null;
    if (!bans.every((id) => isInteger(id) && id > 0)) return null;
    const log = parseLog(compact.l);
    if (!log) return null;
    const core: DraftCore = {
      version: 1,
      mode: fromMode(compact.m),
      firstPick: fromSide(compact.f),
      radiant: expandTeam(radiant),
      dire: expandTeam(dire),
      cmTurn: compact.t,
      allPick: {
        phase,
        userSide: fromSide(userSide),
        userPosition,
        bans: [...bans],
      },
      log,
    };
    const state = restoreDraftCore(core);
    if (!state) return null;
    // Consistency gate: the compact team arrays and turn counter are redundant
    // encodings of the log-derived state. A link produced by encodeDraft
    // always agrees with itself; a mismatch means the payload was truncated
    // or hand-edited, so reject it instead of silently restoring a different
    // (or blank) board under a "restored" success message.
    if (compact.m === 'c' ? state.cmTurn !== compact.t : compact.t !== 0) return null;
    const pickSet = (team: CompactTeam) =>
      team.p
        .filter((pick): pick is [number, number] => pick !== 0)
        .map(([heroId, position]) => `${heroId}:${position}`)
        .sort()
        .join(',');
    const sameBoard = (team: CompactTeam, side: Side) => {
      const actual = state[side];
      const actualPicks = getTeamPicks(state, side)
        .map((pick) => `${pick.heroId}:${pick.position}`)
        .sort()
        .join(',');
      const actualBans = [...actual.bans].sort((a, b) => a - b).join(',');
      const expectedBans = [...team.b].sort((a, b) => a - b).join(',');
      return pickSet(team) === actualPicks && expectedBans === actualBans;
    };
    if (!sameBoard(radiant, 'radiant') || !sameBoard(dire, 'dire')) return null;
    const expectedApBans = [...bans].sort((a, b) => a - b).join(',');
    const actualApBans = [...state.allPick.bans].sort((a, b) => a - b).join(',');
    if (expectedApBans !== actualApBans) return null;
    const warnings: string[] = [];
    if (envelope.d !== DATASET.id) {
      warnings.push(`This draft was shared from dataset ${envelope.d}; the current dataset is ${DATASET.id}.`);
    }
    if (envelope.p !== DATASET.gamePatch) {
      warnings.push(`This draft was shared on patch ${envelope.p}; curated mechanics are now verified for ${DATASET.gamePatch}. Re-check patch-sensitive interactions.`);
    }
    return { state, datasetId: envelope.d, patch: envelope.p, warnings };
  } catch {
    return null;
  }
}

export function buildShareUrl(state: DraftState, baseHref: string): string {
  // Accept root-relative hrefs too (`/draft/lab`): resolve against the
  // current origin when available instead of throwing on `new URL(...)`.
  let url: URL;
  try {
    url = new URL(baseHref);
  } catch {
    const origin = typeof window !== 'undefined' ? window.location.href : 'http://localhost/';
    url = new URL(baseHref, origin);
  }
  url.hash = '';
  url.search = '';
  url.searchParams.set('d', encodeDraft(state));
  return url.toString();
}

export function readSharePayload(search: string): string | null {
  const params = new URLSearchParams(search);
  const value = params.get('d');
  return value && value.length < 12_000 ? value : null;
}

export function readShareFromLocation(location: Pick<Location, 'search'>): DecodedShare | null {
  const payload = readSharePayload(location.search);
  return payload ? decodeDraft(payload) : null;
}
