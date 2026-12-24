import { describe, expect, it } from 'vitest';
import { createDraftState, executeCommand } from './draft';
import { decodeDraft, encodeDraft } from './share';

function tamper(payload: string, mutate: (envelope: Record<string, unknown>) => void): string {
  const padded = payload.replace(/-/g, '+').replace(/_/g, '/');
  const envelope = JSON.parse(atob(padded.padEnd(Math.ceil(padded.length / 4) * 4, '='))) as Record<
    string,
    unknown
  >;
  mutate(envelope);
  return btoa(JSON.stringify(envelope)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

describe('share envelope hardening', () => {
  const state = (() => {
    const result = executeCommand(createDraftState('quick', 'radiant'), {
      type: 'pick',
      side: 'radiant',
      heroId: 1,
      slot: 0,
    });
    if (!result.ok) throw new Error(result.error);
    return result.state;
  })();
  const payload = encodeDraft(state);

  it('round-trips a genuine payload', () => {
    expect(decodeDraft(payload)).not.toBeNull();
  });

  it('rejects banner-text injection via dataset/patch labels', () => {
    expect(decodeDraft(tamper(payload, (e) => { e.d = 'x'.repeat(500); }))).toBeNull();
    expect(decodeDraft(tamper(payload, (e) => { e.d = ''; }))).toBeNull();
    expect(decodeDraft(tamper(payload, (e) => { e.p = 'click here'; }))).toBeNull();
  });

  it('rejects a tampered pick slot that disagrees with the log', () => {
    // Genuine payload: hero 1 in slot 0 at position 1. Rewriting the slot
    // array to claim position 5 must not restore a different board.
    expect(
      decodeDraft(
        tamper(payload, (e) => {
          const s = e.s as { r: { p: unknown } };
          s.r.p = [[1, 5], 0, 0, 0, 0];
        }),
      ),
    ).toBeNull();
  });

  it('rejects truncated pick slot arrays', () => {
    expect(
      decodeDraft(
        tamper(payload, (e) => {
          const s = e.s as { r: { p: unknown } };
          s.r.p = [[1, 1]];
        }),
      ),
    ).toBeNull();
    expect(
      decodeDraft(
        tamper(payload, (e) => {
          const s = e.s as { d: { p: unknown } };
          s.d.p = [0, 0, 0, 0];
        }),
      ),
    ).toBeNull();
  });

  it('rejects All Pick phase/role config outside All Pick mode', () => {
    // Quick payload carrying a phase-3 / position-5 All Pick config.
    expect(
      decodeDraft(
        tamper(payload, (e) => {
          const s = e.s as { ap: unknown };
          s.ap = [3, 0, 5, []];
        }),
      ),
    ).toBeNull();
    // Same for Captains Mode.
    const captainsPayload = encodeDraft(createDraftState('captains', 'radiant'));
    expect(decodeDraft(captainsPayload)).not.toBeNull();
    expect(
      decodeDraft(
        tamper(captainsPayload, (e) => {
          const s = e.s as { ap: unknown };
          s.ap = [3, 0, 5, []];
        }),
      ),
    ).toBeNull();
  });

  it('accepts a genuine swapSides payload (userSide flips in any mode)', () => {
    const swapped = executeCommand(state, { type: 'swapSides' });
    if (!swapped.ok) throw new Error(swapped.error);
    const decoded = decodeDraft(encodeDraft(swapped.state));
    expect(decoded).not.toBeNull();
    expect(decoded!.state.allPick.userSide).toBe('dire');
    expect(decoded!.state.allPick.phase).toBe(1);
    expect(decoded!.state.allPick.userPosition).toBe(1);
    expect(decoded!.state.dire.picks[0]?.heroId).toBe(1);
  });

  it('accepts genuine non-default All Pick config in All Pick mode', () => {
    const configured = executeCommand(createDraftState('allpick', 'radiant'), {
      type: 'rapConfig',
      phase: 3,
      userSide: 'dire',
      userPosition: 5,
    });
    if (!configured.ok) throw new Error(configured.error);
    const decoded = decodeDraft(encodeDraft(configured.state));
    expect(decoded).not.toBeNull();
    expect(decoded!.state.allPick).toEqual(configured.state.allPick);
  });
});
