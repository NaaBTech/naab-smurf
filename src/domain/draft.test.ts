import { describe, expect, it } from 'vitest';
import { HEROES, HERO_BY_SLUG, heroProfile } from '../data';
import {
  commandError,
  createDraftState,
  currentCmAction,
  executeCommand,
  exportDraftCore,
  getTeam,
  getTeamBans,
  getTeamPicks,
  hasDraftContent,
  openPositions,
  optimalPositionsForTeam,
  restoreDraftCore,
  type DraftState,
} from './draft';
import { CM_SEQUENCE_LENGTH, buildCmSequence, matchesMechanicFilter, otherSide, rapRoundInfo } from './rules';
import { decodeDraft, encodeDraft, buildShareUrl } from './share';

const pool = HEROES.filter((hero) => hero.cmEnabled);
const heroAt = (offset: number) => pool[offset % pool.length];

function freshDraft(mode: 'captains' | 'quick' | 'allpick' = 'captains'): DraftState {
  return createDraftState(mode, 'radiant');
}

function expectOk(result: ReturnType<typeof executeCommand>) {
  expect(result.error).toBeUndefined();
  expect(result.ok).toBe(true);
  return result.state;
}

describe('Captains Mode sequence', () => {
  it('is exactly 24 actions and preserves the 7.34+ 3-2-2 / 4-1-2 / 1-3-1 structure', () => {
    const sequence = buildCmSequence('radiant');
    expect(sequence).toHaveLength(24);
    expect(CM_SEQUENCE_LENGTH).toBe(24);
    expect(sequence.filter((action) => action.kind === 'ban' && action.side === 'radiant')).toHaveLength(7);
    expect(sequence.filter((action) => action.kind === 'ban' && action.side === 'dire')).toHaveLength(7);
    expect(sequence.filter((action) => action.kind === 'pick' && action.side === 'radiant')).toHaveLength(5);
    expect(sequence.filter((action) => action.kind === 'pick' && action.side === 'dire')).toHaveLength(5);
    expect(sequence.map((action) => (action.kind === 'pick' ? 'P' : 'B')).join('')).toBe(
      'BBBBBBBPPBBBPPPPPPBBBBPP',
    );
    expect(sequence.map((action) => (action.side === 'radiant' ? 'R' : 'D')).join('')).toBe(
      ['R', 'R', 'D', 'D', 'R', 'D', 'D', 'R', 'D', 'R', 'R', 'D', 'D', 'R', 'R', 'D', 'D', 'R', 'R', 'D', 'R', 'D', 'R', 'D'].join(''),
    );
  });

  it('maps first-pick to the selected side and second-pick to the other side', () => {
    const radians = buildCmSequence('radiant');
    const dire = buildCmSequence('dire');
    expect(radians[0].side).toBe('radiant');
    expect(radians[2].side).toBe('dire');
    expect(radians[7].side).toBe('radiant');
    expect(dire[0].side).toBe('dire');
    expect(dire[7].side).toBe('dire');
    expect(dire[7].kind).toBe('pick');
    expect(currentCmAction(createDraftState('captains', 'dire'))?.side).toBe('dire');
  });

  it('plays the complete 24-turn draft, with 7 bans and 5 picks per side', () => {
    let state = freshDraft();
    const used = new Set<number>();
    const sequence = buildCmSequence('radiant');
    for (let turn = 0; turn < 24; turn += 1) {
      const action = sequence[turn];
      const hero = pool.find((candidate) => !used.has(candidate.id));
      expect(hero).toBeDefined();
      const result = executeCommand(state, {
        type: action.kind,
        side: action.side,
        heroId: hero!.id,
      });
      expect(result.ok, result.error).toBe(true);
      state = result.state;
      used.add(hero!.id);
    }
    expect(state.cmTurn).toBe(24);
    expect(getTeamPicks(state, 'radiant')).toHaveLength(5);
    expect(getTeamPicks(state, 'dire')).toHaveLength(5);
    expect(getTeamBans(state, 'radiant')).toHaveLength(7);
    expect(getTeamBans(state, 'dire')).toHaveLength(7);
    expect(currentCmAction(state)).toBeNull();
  });

  it('rejects out-of-turn, duplicate and wrong-action selections', () => {
    let state = freshDraft();
    const firstAction = currentCmAction(state)!;
    const wrongSide = firstAction.side === 'radiant' ? 'dire' : 'radiant';
    expect(commandError(state, { type: 'ban', side: wrongSide, heroId: heroAt(0).id })).toMatch(/turn/i);
    expect(commandError(state, { type: 'pick', side: firstAction.side, heroId: heroAt(0).id })).toMatch(/ban turn/i);
    state = expectOk(executeCommand(state, { type: 'ban', side: firstAction.side, heroId: heroAt(0).id }));
    expect(commandError(state, { type: 'ban', side: currentCmAction(state)!.side, heroId: heroAt(0).id })).toMatch(
      /already/i,
    );
  });

  it('does not allow direct removal or replacement in Captains Mode', () => {
    let state = freshDraft();
    const sequence = buildCmSequence('radiant');
    for (let turn = 0; turn < 8; turn += 1) {
      const action = sequence[turn];
      state = expectOk(
        executeCommand(state, { type: action.kind, side: action.side, heroId: heroAt(turn + 1).id }),
      );
    }
    const picked = getTeamPicks(state, 'radiant')[0];
    expect(commandError(state, { type: 'remove', side: 'radiant', heroId: picked.heroId })).toMatch(/undo/i);
  });

  it('supports multi-step undo, redo, and a history-preserving reset', () => {
    let state = freshDraft();
    const sequence = buildCmSequence('radiant');
    for (let turn = 0; turn < 3; turn += 1) {
      const action = sequence[turn];
      state = expectOk(
        executeCommand(state, { type: action.kind, side: action.side, heroId: heroAt(turn + 2).id }),
      );
    }
    expect(state.cmTurn).toBe(3);
    state = expectOk(executeCommand(state, { type: 'undo' }));
    expect(state.cmTurn).toBe(2);
    state = expectOk(executeCommand(state, { type: 'undo' }));
    expect(state.cmTurn).toBe(1);
    state = expectOk(executeCommand(state, { type: 'redo' }));
    expect(state.cmTurn).toBe(2);
    expect(state.past).toHaveLength(2);
    const beforeReset = state;
    state = expectOk(executeCommand(state, { type: 'reset' }));
    expect(state.cmTurn).toBe(0);
    expect(state.log).toHaveLength(0);
    state = expectOk(executeCommand(state, { type: 'undo' }));
    expect(state.cmTurn).toBe(beforeReset.cmTurn);
    expect(getTeamBans(state, 'radiant')).toEqual(getTeamBans(beforeReset, 'radiant'));
  });

  it('refuses first-pick changes after the draft starts', () => {
    let state = freshDraft();
    state = expectOk(
      executeCommand(state, { type: 'ban', side: 'radiant', heroId: heroAt(0).id }),
    );
    expect(commandError(state, { type: 'setFirstPick', side: 'dire' })).toMatch(/reset|started/i);
    state = expectOk(executeCommand(state, { type: 'reset' }));
    state = expectOk(executeCommand(state, { type: 'setFirstPick', side: 'dire' }));
    expect(state.firstPick).toBe('dire');
    expect(currentCmAction(state)?.side).toBe('dire');
    expect(state.cmTurn).toBe(0);
    // Re-selecting the active side is a no-op and does not pollute undo history.
    const pastCount = state.past.length;
    state = expectOk(executeCommand(state, { type: 'setFirstPick', side: 'dire' }));
    expect(state.past).toHaveLength(pastCount);
  });

  it('switches mode as a reversible, resetting command', () => {
    let state = freshDraft();
    state = expectOk(executeCommand(state, { type: 'ban', side: 'radiant', heroId: heroAt(0).id }));
    state = expectOk(executeCommand(state, { type: 'setMode', mode: 'quick' }));
    expect(state.mode).toBe('quick');
    expect(state.cmTurn).toBe(0);
    expect(getTeamBans(state, 'radiant')).toHaveLength(0);
    state = expectOk(executeCommand(state, { type: 'undo' }));
    expect(state.mode).toBe('captains');
    expect(state.cmTurn).toBe(1);
  });
});

describe('Quick Draft', () => {
  it('builds both lineups, prevents duplicates and supports replace/remove', () => {
    let state = freshDraft('quick');
    state = expectOk(executeCommand(state, { type: 'pick', side: 'radiant', heroId: heroAt(1).id, slot: 0 }));
    state = expectOk(executeCommand(state, { type: 'pick', side: 'radiant', heroId: heroAt(2).id, slot: 4 }));
    expect(commandError(state, { type: 'pick', side: 'dire', heroId: heroAt(1).id })).toMatch(/already/i);
    state = expectOk(executeCommand(state, { type: 'pick', side: 'dire', heroId: heroAt(3).id, slot: 2 }));
    expect(getTeamPicks(state, 'dire')).toHaveLength(1);
    state = expectOk(
      executeCommand(state, { type: 'replace', side: 'radiant', heroId: heroAt(1).id, newHeroId: heroAt(4).id }),
    );
    expect(getTeamPicks(state, 'radiant').some((pick) => pick.heroId === heroAt(4).id)).toBe(true);
    state = expectOk(executeCommand(state, { type: 'remove', side: 'radiant', heroId: heroAt(2).id }));
    expect(getTeamPicks(state, 'radiant')).toHaveLength(1);
  });

  it('assigns flexible positions and swaps a position when occupied', () => {
    let state = freshDraft('quick');
    state = expectOk(executeCommand(state, { type: 'pick', side: 'radiant', heroId: heroAt(5).id, slot: 0 }));
    state = expectOk(executeCommand(state, { type: 'pick', side: 'radiant', heroId: heroAt(6).id, slot: 1 }));
    const [first, second] = getTeamPicks(state, 'radiant');
    expect(first.position).toBe(1);
    expect(second.position).toBe(2);
    state = expectOk(
      executeCommand(state, { type: 'assignPosition', side: 'radiant', heroId: first.heroId, position: 2 }),
    );
    const after = getTeamPicks(state, 'radiant');
    expect(after.find((pick) => pick.heroId === first.heroId)?.position).toBe(2);
    expect(after.find((pick) => pick.heroId === second.heroId)?.position).toBe(1);
    expect(openPositions(state, 'radiant')).toHaveLength(3);

    // Position swaps must survive share encoding/decoding via log replay.
    const roundTripped = decodeDraft(encodeDraft(state));
    expect(roundTripped).not.toBeNull();
    const rtPicks = getTeamPicks(roundTripped!.state, 'radiant');
    expect(rtPicks.find((pick) => pick.heroId === first.heroId)?.position).toBe(2);
    expect(rtPicks.find((pick) => pick.heroId === second.heroId)?.position).toBe(1);
  });

  it('normalises an occupied explicit position instead of duplicating it', () => {
    let state = freshDraft('quick');
    state = expectOk(
      executeCommand(state, { type: 'pick', side: 'radiant', heroId: heroAt(40).id, slot: 0, position: 1 }),
    );
    state = expectOk(
      executeCommand(state, { type: 'pick', side: 'radiant', heroId: heroAt(41).id, slot: 1, position: 1 }),
    );
    const picks = getTeamPicks(state, 'radiant');
    expect(picks).toHaveLength(2);
    expect(new Set(picks.map((pick) => pick.position)).size).toBe(2);
    expect(picks.find((pick) => pick.heroId === heroAt(40).id)?.position).toBe(1);
  });

  it('swaps Radiant and Dire while preserving each lineup', () => {
    let state = freshDraft('quick');
    state = expectOk(executeCommand(state, { type: 'pick', side: 'radiant', heroId: heroAt(7).id, slot: 0 }));
    state = expectOk(executeCommand(state, { type: 'pick', side: 'dire', heroId: heroAt(8).id, slot: 0 }));
    state = expectOk(executeCommand(state, { type: 'swapSides' }));
    expect(getTeamPicks(state, 'dire')[0].heroId).toBe(heroAt(7).id);
    expect(getTeamPicks(state, 'radiant')[0].heroId).toBe(heroAt(8).id);
    state = expectOk(executeCommand(state, { type: 'undo' }));
    expect(getTeamPicks(state, 'radiant')[0].heroId).toBe(heroAt(7).id);
  });

  it('auto-fits off-role heroes to their natural Dota 2 positions with undo support', () => {
    const am = HERO_BY_SLUG.get('antimage')!;
    const axe = HERO_BY_SLUG.get('axe')!;
    const cm = HERO_BY_SLUG.get('crystal_maiden')!;
    let state = freshDraft('quick');
    state = expectOk(executeCommand(state, { type: 'pick', side: 'dire', heroId: cm.id, slot: 0, position: 1 }));
    state = expectOk(executeCommand(state, { type: 'pick', side: 'dire', heroId: axe.id, slot: 1, position: 5 }));
    state = expectOk(executeCommand(state, { type: 'pick', side: 'dire', heroId: am.id, slot: 2, position: 3 }));

    const optimal = optimalPositionsForTeam(getTeamPicks(state, 'dire'));
    expect(optimal.get(am.id)).toBe(1);
    expect(optimal.get(axe.id)).toBe(3);
    expect(optimal.get(cm.id)).toBe(5);

    state = expectOk(executeCommand(state, { type: 'fitPositions', side: 'dire' }));
    const fitted = getTeamPicks(state, 'dire');
    expect(fitted.find((p) => p.heroId === am.id)?.position).toBe(1);
    expect(fitted.find((p) => p.heroId === axe.id)?.position).toBe(3);
    expect(fitted.find((p) => p.heroId === cm.id)?.position).toBe(5);

    state = expectOk(executeCommand(state, { type: 'undo' }));
    expect(getTeamPicks(state, 'dire').find((p) => p.heroId === cm.id)?.position).toBe(1);
  });
});

describe('Ranked All Pick assistant', () => {
  it('enforces 2 / 2 / 1 revealed picks per team across phases', () => {
    let state = createDraftState('allpick', 'radiant');
    state = expectOk(executeCommand(state, { type: 'pick', side: 'radiant', heroId: heroAt(9).id }));
    state = expectOk(executeCommand(state, { type: 'pick', side: 'dire', heroId: heroAt(10).id }));
    state = expectOk(executeCommand(state, { type: 'pick', side: 'radiant', heroId: heroAt(11).id }));
    state = expectOk(executeCommand(state, { type: 'pick', side: 'dire', heroId: heroAt(12).id }));
    expect(commandError(state, { type: 'pick', side: 'radiant', heroId: heroAt(13).id })).toMatch(/phase 1/i);
    state = expectOk(executeCommand(state, { type: 'rapConfig', phase: 2 }));
    state = expectOk(executeCommand(state, { type: 'pick', side: 'radiant', heroId: heroAt(13).id }));
    state = expectOk(executeCommand(state, { type: 'pick', side: 'dire', heroId: heroAt(14).id }));
    state = expectOk(executeCommand(state, { type: 'pick', side: 'radiant', heroId: heroAt(15).id }));
    state = expectOk(executeCommand(state, { type: 'pick', side: 'dire', heroId: heroAt(16).id }));
    state = expectOk(executeCommand(state, { type: 'rapConfig', phase: 3 }));
    state = expectOk(executeCommand(state, { type: 'pick', side: 'radiant', heroId: heroAt(17).id }));
    state = expectOk(executeCommand(state, { type: 'pick', side: 'dire', heroId: heroAt(18).id }));
    expect(commandError(state, { type: 'pick', side: 'radiant', heroId: heroAt(19).id })).toMatch(/five|allows/i);
    expect(getTeamPicks(state, 'radiant')).toHaveLength(5);
  });

  it('records up to 16 known system bans without duplicates', () => {
    let state = createDraftState('allpick', 'radiant');
    for (let i = 0; i < 16; i += 1) {
      state = expectOk(executeCommand(state, { type: 'rapBan', heroId: heroAt(i).id }));
    }
    expect(state.allPick.bans).toHaveLength(16);
    expect(commandError(state, { type: 'rapBan', heroId: heroAt(20).id })).toMatch(/16/i);
    expect(commandError(state, { type: 'rapBan', heroId: heroAt(1).id })).toMatch(/already/i);
  });

  it('keeps the declared role when it is free and falls back when it is taken', () => {
    let state = createDraftState('allpick', 'radiant');
    state = expectOk(executeCommand(state, { type: 'pick', side: 'radiant', heroId: heroAt(50).id, position: 4 }));
    state = expectOk(executeCommand(state, { type: 'pick', side: 'radiant', heroId: heroAt(51).id, position: 4 }));
    const picks = getTeamPicks(state, 'radiant');
    expect(picks[0].position).toBe(4);
    expect(new Set(picks.map((pick) => pick.position)).size).toBe(2);
  });
});

function forgeShare(value: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const VALID_SHARE = {
  d: 'naab-2026.11.23',
  p: '7.42a',
  s: {
    v: 1,
    m: 'c',
    f: 0,
    r: { p: [], b: [] },
    d: { p: [], b: [] },
    t: 0,
    ap: [1, 0, 1, []],
    l: [],
  },
};

describe('Draft sharing', () => {
  it('rejects a tampered envelope instead of coercing it', () => {
    expect(decodeDraft(forgeShare({ ...VALID_SHARE, s: { ...VALID_SHARE.s, m: 'z' } }))).toBeNull();
    expect(decodeDraft(forgeShare({ ...VALID_SHARE, s: { ...VALID_SHARE.s, f: 5 } }))).toBeNull();
    expect(decodeDraft(forgeShare({ ...VALID_SHARE, s: { ...VALID_SHARE.s, t: 99 } }))).toBeNull();
    expect(decodeDraft(forgeShare({ ...VALID_SHARE, s: { ...VALID_SHARE.s, t: 1.5 } }))).toBeNull();
    expect(decodeDraft(forgeShare({ ...VALID_SHARE, s: { ...VALID_SHARE.s, ap: [1, 0, 9, []] } }))).toBeNull();
    expect(decodeDraft(forgeShare({ ...VALID_SHARE, s: { ...VALID_SHARE.s, ap: null } }))).toBeNull();
    expect(decodeDraft(forgeShare({ ...VALID_SHARE, s: { ...VALID_SHARE.s, l: [{ side: 0, kind: 0, heroId: 1 }] } }))).toBeNull();
    expect(decodeDraft(forgeShare({ ...VALID_SHARE, s: { ...VALID_SHARE.s, l: [[0, 2, 1, 1]] } }))).toBeNull();
    expect(
      decodeDraft(forgeShare({ ...VALID_SHARE, s: { ...VALID_SHARE.s, r: { p: [[1, 1, 1]], b: [] } } })),
    ).toBeNull();
    expect(decodeDraft(forgeShare({ ...VALID_SHARE, s: { ...VALID_SHARE.s, r: null } }))).toBeNull();
    expect(decodeDraft(forgeShare({ ...VALID_SHARE, d: 7 }))).toBeNull();
    expect(decodeDraft('eyJkIjoieCJ9')).toBeNull();
  });

  it('rebuilds turns and phases from the legal sequence, not the payload', () => {
    const core = exportDraftCore(freshDraft());
    core.log = [{ side: 'radiant', kind: 'ban', heroId: heroAt(60).id, turn: 99, phase: 'Fake phase' }];
    const restored = restoreDraftCore(core);
    expect(restored).not.toBeNull();
    expect(restored!.log[0].turn).toBe(1);
    expect(restored!.log[0].phase).toBe('Ban Phase 1');
    expect(restored!.cmTurn).toBe(1);
  });

  it('round-trips a partial Captains Mode draft with picks, bans and positions', () => {
    let state = freshDraft();
    const sequence = buildCmSequence('radiant');
    for (let turn = 0; turn < 9; turn += 1) {
      const action = sequence[turn];
      state = expectOk(
        executeCommand(state, { type: action.kind, side: action.side, heroId: heroAt(turn + 20).id }),
      );
    }
    const encoded = encodeDraft(state);
    expect(encoded.length).toBeGreaterThan(20);
    const decoded = decodeDraft(encoded);
    expect(decoded).not.toBeNull();
    expect(decoded!.state.mode).toBe('captains');
    expect(decoded!.state.cmTurn).toBe(9);
    expect(getTeamPicks(decoded!.state, 'radiant')).toHaveLength(1);
    expect(getTeamPicks(decoded!.state, 'dire')).toHaveLength(1);
    expect(getTeamBans(decoded!.state, 'radiant')).toHaveLength(3);
    expect(getTeamBans(decoded!.state, 'dire')).toHaveLength(4);
    expect(decoded!.state.firstPick).toBe('radiant');
    expect(decoded!.patch).toBe('7.42a');
  });

  it('round-trips a quick draft and rejects malformed payloads', () => {
    let state = freshDraft('quick');
    state = expectOk(executeCommand(state, { type: 'pick', side: 'radiant', heroId: heroAt(30).id, slot: 0 }));
    state = expectOk(executeCommand(state, { type: 'pick', side: 'dire', heroId: heroAt(31).id, slot: 3 }));
    const decoded = decodeDraft(encodeDraft(state));
    expect(decoded?.state.mode).toBe('quick');
    expect(getTeamPicks(decoded!.state, 'dire')[0].position).toBe(4);
    expect(decodeDraft('not-a-valid-payload')).toBeNull();
    expect(decodeDraft('')).toBeNull();
  });

  it('validates untrusted core objects and strips duplicate heroes', () => {
    const core = exportDraftCore(freshDraft('quick'));
    const malicious = {
      ...core,
      radiant: {
        picks: [
          { heroId: 1, position: 1 },
          { heroId: 1, position: 2 },
        ],
        bans: [],
      },
      log: [
        { side: 'radiant', kind: 'pick', heroId: 1, position: 1 },
        { side: 'radiant', kind: 'pick', heroId: 1, position: 2 },
      ],
    };
    const restored = restoreDraftCore(malicious);
    expect(restored).not.toBeNull();
    expect(getTeamPicks(restored!, 'radiant')).toHaveLength(1);
    expect(restoreDraftCore({ version: 99 })).toBeNull();
    expect(restoreDraftCore(null)).toBeNull();

    // Duplicate bans in an untrusted core are deduplicated before enforcing the 16-ban cap.
    const dupBans = exportDraftCore(freshDraft('allpick'));
    const unique16 = pool.slice(0, 16).map((h) => h.id);
    dupBans.allPick.bans = [unique16[0], unique16[0], unique16[0], ...unique16.slice(1)];
    const restoredBans = restoreDraftCore(dupBans)!;
    expect(restoredBans.allPick.bans).toHaveLength(16);
    expect(restoredBans.allPick.bans).toEqual(unique16);

    const collision = exportDraftCore(freshDraft('quick'));
    collision.log = [
      { side: 'radiant', kind: 'pick', heroId: 1, position: 1 },
      { side: 'radiant', kind: 'pick', heroId: 2, position: 1 },
      { side: 'radiant', kind: 'pick', heroId: 3, position: 1 },
    ];
    const normalized = restoreDraftCore(collision)!;
    const assigned = getTeamPicks(normalized, 'radiant').map((pick) => pick.position);
    expect(new Set(assigned).size).toBe(assigned.length);
    expect(assigned[0]).toBe(1);
  });

  it('does not populate Captains Mode from team arrays when the action log is empty', () => {
    const core = exportDraftCore(freshDraft('captains'));
    core.radiant.picks[0] = { heroId: heroAt(10).id, position: 1 };
    core.dire.bans = [heroAt(11).id];
    const restored = restoreDraftCore(core);
    expect(restored).not.toBeNull();
    expect(getTeamPicks(restored!, 'radiant')).toHaveLength(0);
    expect(getTeamBans(restored!, 'dire')).toHaveLength(0);
    expect(restored!.cmTurn).toBe(0);
  });

  it('moves and swaps picks via movePick across slots and sides with full undo/redo', () => {
    let state = freshDraft('quick');
    const a = heroAt(0);
    const b = heroAt(1);
    const c = heroAt(2);
    state = expectOk(executeCommand(state, { type: 'pick', side: 'radiant', heroId: a.id, position: 1 }));
    state = expectOk(executeCommand(state, { type: 'pick', side: 'radiant', heroId: b.id, position: 2 }));
    state = expectOk(executeCommand(state, { type: 'pick', side: 'dire', heroId: c.id, position: 3 }));

    // Same-side swap between Pos 1 and Pos 2.
    state = expectOk(
      executeCommand(state, { type: 'movePick', fromSide: 'radiant', fromPosition: 1, toSide: 'radiant', toPosition: 2 }),
    );
    expect(getTeamPicks(state, 'radiant').find((p) => p.heroId === a.id)?.position).toBe(2);
    expect(getTeamPicks(state, 'radiant').find((p) => p.heroId === b.id)?.position).toBe(1);

    // Cross-side move into an empty slot on Dire.
    state = expectOk(
      executeCommand(state, { type: 'movePick', fromSide: 'radiant', fromPosition: 1, toSide: 'dire', toPosition: 4 }),
    );
    expect(getTeamPicks(state, 'radiant').some((p) => p.heroId === b.id)).toBe(false);
    expect(getTeamPicks(state, 'dire').find((p) => p.heroId === b.id)?.position).toBe(4);

    // Cross-side swap between occupied positions (Radiant Pos 2 <-> Dire Pos 3).
    state = expectOk(
      executeCommand(state, { type: 'movePick', fromSide: 'radiant', fromPosition: 2, toSide: 'dire', toPosition: 3 }),
    );
    expect(getTeamPicks(state, 'radiant').find((p) => p.heroId === c.id)?.position).toBe(2);
    expect(getTeamPicks(state, 'dire').find((p) => p.heroId === a.id)?.position).toBe(3);

    // Undo restores prior state.
    state = expectOk(executeCommand(state, { type: 'undo' }));
    expect(getTeamPicks(state, 'radiant').find((p) => p.heroId === a.id)?.position).toBe(2);
    expect(getTeamPicks(state, 'dire').find((p) => p.heroId === c.id)?.position).toBe(3);
  });

  it('ignores allPick.bans when restoring Captains Mode or Quick Draft payloads', () => {
    const blockedHero = heroAt(0);
    const cmCore = exportDraftCore(freshDraft('captains'));
    cmCore.allPick.bans = [blockedHero.id];
    const restoredCm = restoreDraftCore(cmCore)!;
    expect(restoredCm.allPick.bans).toEqual([]);
    expect(commandError(restoredCm, { type: 'ban', side: 'radiant', heroId: blockedHero.id })).toBeNull();

    const quickCore = exportDraftCore(freshDraft('quick'));
    quickCore.allPick.bans = [blockedHero.id];
    const restoredQuick = restoreDraftCore(quickCore)!;
    expect(restoredQuick.allPick.bans).toEqual([]);
    expect(commandError(restoredQuick, { type: 'pick', side: 'radiant', heroId: blockedHero.id })).toBeNull();
  });

  it('ignores team bans from a log-less Quick Draft payload (no command can create them)', () => {
    const blockedHero = heroAt(1);
    const core = exportDraftCore(freshDraft('quick'));
    core.radiant.picks[0] = { heroId: heroAt(0).id, position: 1 };
    core.radiant.bans = [blockedHero.id];
    core.log = [];
    const restored = restoreDraftCore(core)!;
    expect(restored.radiant.bans).toEqual([]);
    expect(commandError(restored, { type: 'pick', side: 'radiant', heroId: blockedHero.id })).toBeNull();
  });

  it('rejects out-of-range or occupied pick slots in every mode', () => {
    let cm = freshDraft('captains');
    for (let i = 0; i < 7; i += 1) {
      const action = currentCmAction(cm)!;
      cm = expectOk(executeCommand(cm, { type: 'ban', side: action.side, heroId: heroAt(i).id }));
    }
    const pickTurn = currentCmAction(cm)!;
    expect(commandError(cm, { type: 'pick', side: pickTurn.side, heroId: heroAt(12).id, slot: 99 })).toMatch(/slot/i);
    expect(commandError(cm, { type: 'pick', side: pickTurn.side, heroId: heroAt(12).id, slot: -1 })).toMatch(/slot/i);
    expect(commandError(cm, { type: 'pick', side: pickTurn.side, heroId: heroAt(12).id, slot: 0.5 })).toMatch(/slot/i);
    cm = expectOk(executeCommand(cm, { type: 'pick', side: pickTurn.side, heroId: heroAt(12).id, slot: 0 }));
    expect(cm[pickTurn.side].picks).toHaveLength(5);
    // Slot validation runs before the turn check, so naming the occupied slot
    // on the side that just picked reports the slot, not the turn order.
    expect(commandError(cm, { type: 'pick', side: pickTurn.side, heroId: heroAt(13).id, slot: 0 })).toMatch(/occupied/i);

    const rap = freshDraft('allpick');
    expect(commandError(rap, { type: 'pick', side: 'radiant', heroId: heroAt(0).id, slot: 5 })).toMatch(/slot/i);
  });

  it('treats no-change Ranked All Pick config and ban-clearing as no-ops (redo history survives)', () => {
    let rap = freshDraft('allpick');
    rap = expectOk(executeCommand(rap, { type: 'pick', side: 'radiant', heroId: heroAt(0).id, position: 1 }));
    rap = expectOk(executeCommand(rap, { type: 'undo' }));
    expect(rap.future).toHaveLength(1);

    // Re-selecting the already-active phase/side/role must not push a snapshot.
    const sameConfig = executeCommand(rap, { type: 'rapConfig', phase: 1, userSide: 'radiant', userPosition: 1 });
    expect(sameConfig.ok).toBe(true);
    expect(sameConfig.state).toBe(rap);
    expect(sameConfig.state.future).toHaveLength(1);

    // Clearing an already-empty ban list must not push a snapshot either.
    const cleared = executeCommand(rap, { type: 'rapClearBans' });
    expect(cleared.ok).toBe(true);
    expect(cleared.state).toBe(rap);

    // Redo still works after those no-ops.
    rap = expectOk(executeCommand(rap, { type: 'redo' }));
    expect(getTeamPicks(rap, 'radiant')).toHaveLength(1);
  });

  it('preserves fallback-imported picks across a later edit, re-restore, and share', () => {
    const core = exportDraftCore(freshDraft('quick'));
    core.radiant.picks[0] = { heroId: heroAt(0).id, position: 1 };
    core.radiant.picks[2] = { heroId: heroAt(1).id, position: 3 };
    core.dire.picks[1] = { heroId: heroAt(2).id, position: 2 };
    core.log = [];

    let restored = restoreDraftCore(core)!;
    expect(getTeamPicks(restored, 'radiant')).toHaveLength(2);
    restored = expectOk(executeCommand(restored, { type: 'pick', side: 'radiant', heroId: heroAt(3).id }));

    const again = restoreDraftCore(exportDraftCore(restored))!;
    expect(getTeamPicks(again, 'radiant').map((p) => p.heroId).sort((a, b) => a - b)).toEqual(
      [heroAt(0).id, heroAt(1).id, heroAt(3).id].sort((a, b) => a - b),
    );
    expect(getTeamPicks(again, 'dire').map((p) => p.heroId)).toEqual([heroAt(2).id]);

    const shared = decodeDraft(encodeDraft(restored))!;
    expect(getTeamPicks(shared.state, 'radiant')).toHaveLength(3);
    expect(getTeamPicks(shared.state, 'dire')).toHaveLength(1);
  });

  it('fails closed on invalid runtime sides instead of coercing to Dire', () => {
    expect(() => buildCmSequence('mid' as never)).toThrow(TypeError);
    expect(() => otherSide('mid' as never)).toThrow(TypeError);
    expect(() => getTeam(freshDraft('quick'), 'mid' as never)).toThrow(TypeError);
  });

  it('round-trips share payloads after swapSides, cross-side moves, replace/remove, and RAP bans', () => {
    // swapSides
    let swapped = freshDraft('quick');
    swapped = expectOk(executeCommand(swapped, { type: 'pick', side: 'radiant', heroId: heroAt(0).id }));
    swapped = expectOk(executeCommand(swapped, { type: 'pick', side: 'dire', heroId: heroAt(1).id }));
    swapped = expectOk(executeCommand(swapped, { type: 'swapSides' }));
    const swappedBack = decodeDraft(encodeDraft(swapped))!;
    expect(getTeamPicks(swappedBack.state, 'radiant').map((p) => p.heroId)).toEqual([heroAt(1).id]);
    expect(getTeamPicks(swappedBack.state, 'dire').map((p) => p.heroId)).toEqual([heroAt(0).id]);

    // Cross-side movePick
    let moved = freshDraft('quick');
    moved = expectOk(executeCommand(moved, { type: 'pick', side: 'radiant', heroId: heroAt(2).id, position: 1 }));
    moved = expectOk(
      executeCommand(moved, { type: 'movePick', fromSide: 'radiant', fromPosition: 1, toSide: 'dire', toPosition: 2 }),
    );
    const movedBack = decodeDraft(encodeDraft(moved))!;
    expect(getTeamPicks(movedBack.state, 'radiant')).toHaveLength(0);
    expect(getTeamPicks(movedBack.state, 'dire')).toEqual([{ heroId: heroAt(2).id, position: 2 }]);

    // Replace then remove
    let edited = freshDraft('quick');
    edited = expectOk(executeCommand(edited, { type: 'pick', side: 'radiant', heroId: heroAt(3).id }));
    edited = expectOk(executeCommand(edited, { type: 'pick', side: 'radiant', heroId: heroAt(4).id }));
    edited = expectOk(executeCommand(edited, { type: 'replace', side: 'radiant', heroId: heroAt(3).id, newHeroId: heroAt(5).id }));
    edited = expectOk(executeCommand(edited, { type: 'remove', side: 'radiant', heroId: heroAt(4).id }));
    const editedBack = decodeDraft(encodeDraft(edited))!;
    expect(getTeamPicks(editedBack.state, 'radiant').map((p) => p.heroId)).toEqual([heroAt(5).id]);

    // RAP config + known bans + picks
    let rap = freshDraft('allpick');
    rap = expectOk(executeCommand(rap, { type: 'rapConfig', phase: 2, userSide: 'dire', userPosition: 2 }));
    rap = expectOk(executeCommand(rap, { type: 'rapBan', heroId: heroAt(6).id }));
    rap = expectOk(executeCommand(rap, { type: 'pick', side: 'radiant', heroId: heroAt(7).id }));
    rap = expectOk(executeCommand(rap, { type: 'pick', side: 'dire', heroId: heroAt(8).id }));
    const rapBack = decodeDraft(encodeDraft(rap))!;
    expect(rapBack.state.allPick).toEqual(rap.allPick);
    expect(getTeamPicks(rapBack.state, 'radiant').map((p) => p.heroId)).toEqual([heroAt(7).id]);
    expect(getTeamPicks(rapBack.state, 'dire').map((p) => p.heroId)).toEqual([heroAt(8).id]);
  });

  it('builds share URLs from root-relative bases without throwing', () => {
    const state = expectOk(executeCommand(freshDraft('quick'), { type: 'pick', side: 'radiant', heroId: heroAt(9).id }));
    const url = buildShareUrl(state, '/draft/lab');
    expect(url).toContain('/draft/lab?d=');
    const payload = new URL(url).searchParams.get('d')!;
    expect(getTeamPicks(decodeDraft(payload)!.state, 'radiant').map((p) => p.heroId)).toEqual([heroAt(9).id]);
  });

  it('preserves Quick board slot indices through a share round-trip', () => {
    let state = freshDraft('quick');
    state = expectOk(
      executeCommand(state, { type: 'pick', side: 'dire', heroId: heroAt(5).id, slot: 3, position: 4 }),
    );
    const decoded = decodeDraft(encodeDraft(state))!;
    expect(decoded.state.dire.picks[3]?.heroId).toBe(heroAt(5).id);
    expect(decoded.state.dire.picks[3]?.position).toBe(4);
  });

  it('rejects tampered share payloads whose teams or turn counter disagree with the log', () => {
    const fromBase64Url = (value: string) =>
      new TextDecoder().decode(
        Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=')), (c) => c.charCodeAt(0)),
      );
    const toBase64Url = (text: string) =>
      btoa(String.fromCharCode(...new TextEncoder().encode(text)))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
    const tamper = (payload: string, mutate: (env: { s: Record<string, unknown> }) => void) => {
      const env = JSON.parse(fromBase64Url(payload)) as { s: Record<string, unknown> };
      mutate(env);
      return toBase64Url(JSON.stringify(env));
    };

    let cm = freshDraft('captains');
    for (let i = 0; i < 8; i += 1) {
      const action = currentCmAction(cm)!;
      cm = expectOk(executeCommand(cm, { type: action.kind, side: action.side, heroId: heroAt(i).id }));
    }
    const payload = encodeDraft(cm);
    expect(decodeDraft(payload)).not.toBeNull();
    // Turn counter lying about progress.
    expect(
      decodeDraft(
        tamper(payload, (env) => {
          env.s.t = 3;
        }),
      ),
    ).toBeNull();
    // Team array naming a hero the log never picked.
    expect(
      decodeDraft(
        tamper(payload, (env) => {
          const s = env.s as unknown as { r: { p: Array<[number, number] | 0> } };
          s.r.p[0] = [heroAt(50).id, 1];
        }),
      ),
    ).toBeNull();
    // Captains payload with populated teams but an erased log must not decode as a silent blank draft.
    expect(
      decodeDraft(
        tamper(payload, (env) => {
          env.s.l = [];
        }),
      ),
    ).toBeNull();

    // Non-Captains payloads must carry t=0.
    const quickPayload = encodeDraft(freshDraft('quick'));
    expect(
      decodeDraft(
        tamper(quickPayload, (env) => {
          env.s.t = 2;
        }),
      ),
    ).toBeNull();

    // Unknown or non-allpick Ranked All Pick bans must fail the consistency check.
    expect(
      decodeDraft(
        tamper(quickPayload, (env) => {
          const ap = env.s.ap as [number, number, number, number[]];
          ap[3] = [heroAt(0).id];
        }),
      ),
    ).toBeNull();
    const rapPayload = encodeDraft(freshDraft('allpick'));
    expect(
      decodeDraft(
        tamper(rapPayload, (env) => {
          const ap = env.s.ap as [number, number, number, number[]];
          ap[3] = [999_999];
        }),
      ),
    ).toBeNull();
  });

  it('treats non-default config alone as content and rejects invalid runtime enums', () => {
    expect(hasDraftContent(createDraftState('captains', 'dire'))).toBe(true);
    expect(hasDraftContent(createDraftState('quick', 'radiant'))).toBe(false);
    let rap = freshDraft('allpick');
    rap = expectOk(executeCommand(rap, { type: 'rapConfig', phase: 2 }));
    expect(hasDraftContent(rap)).toBe(true);

    expect(commandError(rap, { type: 'pick', side: 'mid' as never, heroId: heroAt(0).id })).toMatch(/Invalid side/);
    expect(commandError(rap, { type: 'setMode', mode: 'bogus' as never })).toMatch(/Invalid mode/);
    expect(() => createDraftState('bogus' as never)).toThrow();
    expect(() => rapRoundInfo(9 as never)).toThrow();
    expect(matchesMechanicFilter(heroProfile(HEROES[0]), 'bogus' as never)).toBe(false);
  });

  it('does not commit a reset on a blank draft or a setMode to the current mode', () => {
    let state = freshDraft('quick');
    state = expectOk(executeCommand(state, { type: 'pick', side: 'radiant', heroId: heroAt(0).id }));
    state = expectOk(executeCommand(state, { type: 'undo' }));
    expect(state.future).toHaveLength(1);

    const reset = executeCommand(state, { type: 'reset' });
    expect(reset.ok).toBe(true);
    expect(reset.state).toBe(state);
    const sameMode = executeCommand(state, { type: 'setMode', mode: 'quick' });
    expect(sameMode.ok).toBe(true);
    expect(sameMode.state).toBe(state);

    state = expectOk(executeCommand(state, { type: 'redo' }));
    expect(getTeamPicks(state, 'radiant')).toHaveLength(1);

    // A Captains draft with only firstPick='dire' has nothing resettable; reset must be a no-op and keep future intact.
    let cm = freshDraft('captains');
    cm = expectOk(executeCommand(cm, { type: 'setFirstPick', side: 'dire' }));
    cm = expectOk(executeCommand(cm, { type: 'ban', side: 'dire', heroId: heroAt(0).id }));
    cm = expectOk(executeCommand(cm, { type: 'undo' }));
    expect(cm.future).toHaveLength(1);
    const cmReset = executeCommand(cm, { type: 'reset' });
    expect(cmReset.ok).toBe(true);
    expect(cmReset.state).toBe(cm);
    expect(cmReset.state.future).toHaveLength(1);
  });

  it('rejects cross-team movePick in Captains Mode and honors Ranked All Pick round caps', () => {
    let cm = freshDraft('captains');
    // Skip first 7 bans then pick Radiant first pick.
    for (let i = 0; i < 7; i += 1) {
      const action = currentCmAction(cm)!;
      cm = expectOk(executeCommand(cm, { type: 'ban', side: action.side, heroId: heroAt(i).id }));
    }
    const pickTurn = currentCmAction(cm)!;
    cm = expectOk(executeCommand(cm, { type: 'pick', side: pickTurn.side, heroId: heroAt(12).id, position: 1 }));
    // Same-side reorder is allowed.
    expect(
      commandError(cm, {
        type: 'movePick',
        fromSide: pickTurn.side,
        fromPosition: 1,
        toSide: pickTurn.side,
        toPosition: 4,
      }),
    ).toBeNull();
    // Cross-side move is rejected.
    expect(
      commandError(cm, {
        type: 'movePick',
        fromSide: pickTurn.side,
        fromPosition: 1,
        toSide: pickTurn.side === 'radiant' ? 'dire' : 'radiant',
        toPosition: 1,
      }),
    ).toMatch(/Captains Mode/);

    // Ranked All Pick round 1 caps 2 picks per team.
    let rap = freshDraft('allpick');
    rap = expectOk(executeCommand(rap, { type: 'pick', side: 'radiant', heroId: heroAt(0).id, position: 1 }));
    rap = expectOk(executeCommand(rap, { type: 'pick', side: 'dire', heroId: heroAt(1).id, position: 1 }));
    rap = expectOk(executeCommand(rap, { type: 'pick', side: 'dire', heroId: heroAt(2).id, position: 2 }));
    // Moving Radiant pick to an empty Dire slot when Dire already has 2 picks fails in round 1.
    expect(
      commandError(rap, { type: 'movePick', fromSide: 'radiant', fromPosition: 1, toSide: 'dire', toPosition: 3 }),
    ).toMatch(/allows 2 revealed picks/);
    // Swapping with an occupied Dire pick succeeds even at cap.
    expect(
      commandError(rap, { type: 'movePick', fromSide: 'radiant', fromPosition: 1, toSide: 'dire', toPosition: 1 }),
    ).toBeNull();
  });
});
