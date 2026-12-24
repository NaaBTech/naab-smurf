# Draft engine architecture

The draft engine is a pure TypeScript domain layer. React renders it; React does not own the rules.

## 1. Layers

```text
rules.ts        immutable sequence, phases, RAP rounds, timers, position labels
     ↓
draft.ts        state, commands, validation, history, persistence core
     ↓
analysis.ts     samples, confidence, composition, lanes, recommendations, bans
     ↓
share.ts        compact URL payload ↔ validated state
     ↓
components/     presentation and interaction only
```

`analysis.ts` never mutates a draft. `draft.ts` never reads the DOM. `share.ts` validates untrusted input through `restoreDraftCore`, not by casting JSON.

## 2. State model

```ts
interface DraftState {
  version: 1;
  mode: 'captains' | 'quick' | 'allpick';
  firstPick: 'radiant' | 'dire';
  radiant: { picks: Array<{ heroId; position } | null>; bans: number[] };
  dire:    { picks: Array<{ heroId; position } | null>; bans: number[] };
  cmTurn: number;                 // 0..24
  allPick: {
    phase: 1 | 2 | 3;
    userSide: Side;
    userPosition: 1 | 2 | 3 | 4 | 5;
    bans: number[];               // global known system bans, max 16
  };
  log: DraftLogEntry[];
  past: DraftCore[];              // snapshots, max 100
  future: DraftCore[];
}
```

Positions live on each pick, so they are flexible. `picks` has five slots in board order; a slot may be empty. A hero appears at most once across both teams' picks and bans. `unavailableHeroIds(state)` is the single source of truth for the picker and recommendations.

`DraftCore` is the serialisable state without history. `exportDraftCore` snapshots it; `restoreDraftCore` revalidates it.

## 3. Captains Mode sequence

`rules.ts` builds the sequence from a first/second-pick pattern. The structure is 7 bans, 2 picks, 3 bans, 6 picks, 4 bans, 2 picks:

```text
Turn  1  First  Ban       Turn 13  Second Pick
Turn  2  First  Ban       Turn 14  First  Pick
Turn  3  Second Ban       Turn 15  First  Pick
Turn  4  Second Ban       Turn 16  Second Pick
Turn  5  First  Ban       Turn 17  Second Pick
Turn  6  Second Ban       Turn 18  First  Pick
Turn  7  Second Ban       Turn 19  First  Ban
Turn  8  First  Pick      Turn 20  Second Ban
Turn  9  Second Pick      Turn 21  First  Ban
Turn 10  First  Ban       Turn 22  Second Ban
Turn 11  First  Ban       Turn 23  First  Pick
Turn 12  Second Ban       Turn 24  Second Pick
```

Per side: 7 bans and 5 picks. Version string: `cm-7.40+`. Phase labels are `Ban 1 / Pick 1 / Ban 2 / Pick 2 / Ban 3 / Pick 3`. Timers are presentation metadata only:

| Timer | Seconds |
|---|---:|
| First ban phase | 15 |
| Other bans | 30 |
| Picks | 30 |
| Reserve | 130 |

The pick structure (2 / 3 / 2 with a final two-pick round) comes from Valve's 7.34 rework. The **third ban phase alternates first, second, first, second**, which is the order labelled `cm24_7.40` in OpenDota's parsed professional drafts; it is not the older block of four bans by one side. The test suite asserts the exact 24-character pattern, the side pattern and both first-pick mappings.

The sequence is not hardcoded into components. `buildCmSequence(firstPick)` maps `first`/`second` to Radiant/Dire.

## 4. Commands and invariants

All mutations go through `executeCommand(state, command)`; it returns `{ state, ok, error }` and never throws on a user action.

| Command | Purpose |
|---|---|
| `pick` | Add a hero to a side/slot with a position |
| `ban` | Add a CM ban |
| `remove` | Remove a quick/all-pick pick |
| `replace` | Replace a quick/all-pick hero, keeping position |
| `assignPosition` | Move a hero; if the target position is occupied, swap |
| `swapSides` | Swap lineups (blocked after a CM draft starts) |
| `setFirstPick` | Change the first-pick side before any action |
| `reset` | Empty the current mode, preserving undo history |
| `undo` / `redo` | Replay snapshots |
| `setMode` | Load a fresh mode, reversible via undo |
| `rapConfig` | Set all-pick phase, user side, user role |
| `rapBan` / `rapClearBans` | Record/clear known system bans |

Invariants enforced in `commandError` before mutation:

1. Hero exists.
2. Hero is not already picked or banned on either side.
3. CM: hero is `cmEnabled`.
4. CM: the current action is the requested kind and side; no action after turn 24.
5. CM: no more than five picks or seven bans per side.
6. Quick: no more than five picks per side; a requested slot must be empty and in range.
7. All Pick: the revealed-pick cap for the current phase is enforced per team (`2`, then `4`, then `5`).
8. No direct removal or replacement in CM.
9. No side swap after CM starts.
10. First-pick change requires `cmTurn === 0` and an empty log.
11. All-pick phase cannot move backwards below the number of picks already held.
12. Known bans are capped at 16 and cannot duplicate picks or other bans.
13. Undo/redo only when the corresponding stack is non-empty.

History is **snapshot based**, not an inverse-command log. `commit` pushes the previous `DraftCore` and clears `future`; the stack is capped at 100. Reset is also a committed command, so reset can be undone. Mode switching is a committed reset, so the previous draft can be recovered with Undo (the UI toast says so).

## 5. Quick Draft

Quick Draft does not force a hero into a single position. `addPick` assigns the requested position when it is free, otherwise the first free position; it never stores a hero in a slot already occupied by another hero. `assignPosition` swaps with the occupant, keeping a legal five-position board. Positions can be changed, heroes replaced or removed, and the sides swapped. Incomplete lineups are legal and analysis explicitly handles `heroes.length < 5`.

All Pick uses the same slot rules. The recording side (`rapTarget`) is separate from `userSide`: you can enter the enemy's revealed heroes without changing which side the recommendations are for. Your own recorded picks use your selected role as their position; enemy picks stay position-flexible.

## 6. Ranked All Pick model

The model represents what a player can see, not the server's hidden state:

- Three reveal rounds: **2 / 2 / 1** picks per team.
- The phase is advanced manually because the UI cannot know when the client reveals the next round.
- The cap is cumulative: 2 in phase 1, 4 in phase 2, 5 in phase 3.
- Bans are entered as **known system bans** (up to 16), globally, optional. Random bans are never simulated or guessed.
- Revealed picks can be recorded for either team. The UI's picker has a `rapTarget` side switch, while `userSide` remains the player's identity and drives the recommendation position.
- Hidden simultaneous picks are not displayed or inferred. Blind-phase recommendations are confidence `insufficient`.

This is an **assistant**, not a matchmaking client. The current matchmaking rules and exact reveal timing are external to the app; the UI states this and does not claim perfect parity.

## 7. Sharing

`share.ts` builds a compact payload:

```json
{ "d": "dataset-id", "p": "7.42a", "s": {
  "v": 1, "m": "c|q|a", "f": 0,
  "r": {"p": [[heroId, position], ..., 0], "b": [heroId]},
  "d": {"p": [...], "b": [...]},
  "t": 9,
  "ap": [phase, userSide, userPosition, [banIds]],
  "l": [[side, kind, heroId, position?]]
}}
```

It is JSON → UTF-8 → base64url. The log is included, so a restored Captains Mode draft retains its action history where valid. The envelope carries the dataset ID and the **game version** the draft was shared on (`p`); an older patch or dataset returns a warning rather than silently reinterpreting the draft. The statistical dataset patch is shown separately in the UI and is not encoded as if it were the game version.

`decodeDraft` treats the payload as hostile and **rejects rather than sanitizes**: a tampered or truncated link must never silently restore a different board under a success message.

- Rejects a non-object, wrong version, unknown mode/side/kind/phase/position, non-integer or out-of-range turn values, malformed pick/ban/log tuples, dataset/patch labels outside their plausible shapes, and oversized arrays.
- Caps payload length before decoding (12,000 characters).
- Replays the log through `restoreDraftCore` against the verified CM sequence, then cross-checks the redundant encodings against each other: the turn counter, both teams' pick/ban sets, the All Pick known-ban set and the full log length must all agree with the restored state. Any disagreement — including entries the restore would have dropped (unknown heroes, duplicates, out-of-turn or CM-unavailable picks, cap violations) — rejects the whole payload.
- Returns `null` for malformed or inconsistent data; the UI starts a fresh draft with an error toast.
- The only soft failures are provenance warnings: a payload shared from a different dataset ID or game patch still restores, with a visible warning naming both versions.

`buildShareUrl` drops any existing hash and query, then sets `?d=...`. This keeps links working on static hosting and in a WordPress subdirectory. On load, `readShareFromLocation` reads `?d`; the router is history-based, so legacy `#/lab` links are migrated to the clean `/lab` route (payload preserved) and the share payload is then removed with `history.replaceState` so the address bar is clean. A relative asset base must never be reintroduced — with history routing a refresh on `/draft/lab` would resolve assets one level too deep.

## 8. Local persistence

`localStorage` key: `naab-smurf.draft.v1`. The stored object is `{ dataset, patch, core }`; it is written 280 ms after a change. On load the core is restored even when the stored dataset ID differs (hero IDs are stable), and the UI warns that the saved draft predates the current dataset instead of silently discarding the user's work. Local restore uses `restoreDraftCore` directly (without the share path's strict cross-checks — it is the user's own saved work, so unknown/duplicate entries are dropped rather than rejecting the whole draft), so a corrupted or old payload cannot crash the app. Private browsing/quota errors are swallowed so drafting still works.

## 9. Determinism and testing

- Hero iteration is stable (name order from the generated dataset; recommendations break ties by name).
- Analysis uses no randomness and no current time except the dataset stamp.
- The same state + context produces the same scores.
- Unit tests cover exact sequence, both first-pick mappings, a full 24-turn draft, wrong turns/actions, duplicates, removal/replacement restrictions, undo/redo/reset, mode switching, set-first-pick after reset, quick positions and side swaps, all-pick caps/bans, share round-trips, malicious payload rejection and all analysis components.
- UI tests cover ban selection and undo, alias search, `/` focus, empty results, mobile panel switching and the share dialog.

The delivered test run is reported in the final delivery summary. Tests use the real generated dataset for deterministic fixtures; they do not assert that a fixture is a real match statistic.

## 10. Extension points

- A server or real-time matchmaking integration would sit behind the same command interface; the domain has no React dependency.
- Additional modes should add a sequence/rules module and a state branch, not conditional JSX.
- A future STRATZ adapter should produce a separate dataset with its own provider/rank/window metadata; do not merge populations inside `matchups.json`.
- RTL/Persian needs a copy extraction pass and a direction-aware layout review. CSS currently uses a mix of physical and logical properties; no translation layer is implemented in this release.
