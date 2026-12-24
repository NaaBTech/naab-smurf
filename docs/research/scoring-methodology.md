# Scoring methodology

NaaB Smurf ranks heroes with **Draft Fit**, a transparent heuristic. It is **not** a win probability, a calibrated forecast, a player-skill estimate or a guarantee. Draft Advantage is a second heuristic for comparing two lineups. Neither is trained on match outcomes as a predictive model.

The design goal is different from a win predictor: expose which evidence supports a call, how strong that evidence is, and which evidence argues against it.

---

## 1. Evidence types are kept separate

| Evidence | What it is | How it enters the score | Label in UI |
|---|---|---|---|
| Statistical matchup | Observed directional hero-vs-hero outcomes | Shrunk delta × confidence weight | `statistical` |
| Mechanical counter | Curated ability interaction or capability rule | Bounded edge | `curated` / `modelled` |
| Synergy | Curated pair/combo or capability complement | Bounded positive edge | `curated` / `modelled` |
| Role fit | Editorial position comfort | −3.9–11 points (off-role is negative) | `modelled` |
| Composition gap | Candidate fills a weak team dimension | 0–14 points | `modelled` |
| Lane outlook | Position-aware lane model + pair sample | ±7 points | `modelled` |
| Meta | Public hero win rate, patch-stamped | ±3 points, confidence weighted | `statistical` |
| Anti-synergy | Newly introduced draft friction | 0–12 penalty | `modelled` |
| Rank/patch context | Dataset mismatch | −1.2 / −2 and confidence downgrade | `data` |

A hero is never labelled universally good or bad. The same hero can be a strong fit in one draft and a weak fit in another.

---

## 2. Matchup sample and small-sample handling

### 2.1 Minimum sample

`matchupSample(heroId, opponentId)` returns `null` when there is no record or `games < 5`. The UI does not show a percentage for an absent or near-empty pair.

### 2.2 Shrinkage

The raw rate is not used directly. A conservative Beta-style prior of **80 games at 50%** shrinks the observed rate:

```text
smoothed = (wins + 80 × 0.5) / (games + 80)
delta    = smoothed − 0.5
```

The prior is deliberately strong because OpenDota's pairwise window is small and its exact sampling window is unpublished. With 40 games, a 60% raw rate shrinks to about 53.3%; with 300 games it is about 57.9%; with 1,000 games it is about 59.3%. The display still shows the raw rate and the game count so the user can see both.

### 2.3 Interval

A **Wilson score interval** at 95% (`z = 1.96`) is computed on the raw wins/games. It is not a Bayesian credible interval and does not correct for provider sampling. It is shown as a range, not used as a ranking weight beyond the confidence band.

### 2.4 Confidence bands

| Games | Confidence | Weight in scoring |
|---:|---|---:|
| < 5 | no sample | 0 |
| 5–29 | insufficient | 0.25 |
| 30–99 | limited | 0.50 |
| 100–299 | moderate | 0.80 |
| 300+ | strong | 1.00 |

These bands describe **sample reliability**, not whether the hero is a good pick. A high-confidence unfavourable matchup is still unfavourable; a low-confidence favourable matchup is not strong evidence.

### 2.5 Recommendation confidence

The recommendation's confidence is a separate aggregate:

- No enemy picks → `insufficient` (blind phase).
- At least 3 statistical samples ≥30 games and a maximum sample ≥200 → `strong`.
- At least 1 sample ≥30 and a maximum ≥80 → `moderate`.
- At least 1 statistical sample ≥30, or a mechanical note, or a synergy link → `limited`.
- Otherwise → `insufficient`.

A selected non-default hero-pool bracket downgrades one band. An analysis-context patch differing from the verified game patch also downgrades one band (there is no patch selector in the UI; the context normally always carries the verified game version). Both are also explained as text. This deliberately separates **data confidence** from **recommendation quality**: a well-explained role/composition recommendation can still have limited matchup evidence.

### 2.6 Meta samples

Public hero rates require ≥200 picks to be shown (`pubRate` is null below that in the dataset). Confidence for the meta term: ≥100,000 picks strong, ≥20,000 moderate, ≥2,000 limited, else insufficient. The meta term is deliberately small (±3) and never dominates a contextual call.

---

## 3. Draft Fit formula

For a candidate hero and a requested position:

```text
score = 50
      + counterPoints        // clamped −14..+14
      + synergyPoints        // clamped   0..+14
      + roleScoreTerm        // natural: 7.7..11; off-role: rolePoints - 5 (-3.9..-0.6)
      + compositionPoints    // clamped   0..+14
      + lanePoints           // clamped  −7..+7
      + metaPoints           // clamped  −3..+3
      − antiSynergyPenalty   // clamped   0..+12
      − rankPenalty          // 1.2 if a non-default bracket is selected
      − patchPenalty         // 2 if context patch ≠ verified game patch (DATASET.gamePatch)
```

The result is rounded and clamped to **1–99**. If there are no enemy picks, it is additionally clamped to **35–85** so a blind-phase read cannot look like a matchup read.

Category bands: **strong** ≥72, **solid** ≥58, **situational** ≥45, **weak** <45.

### 3.1 Counter component

For each of the top four counter evidence items:

- **Statistical:** `clamp(edge × 1.1 × confidenceWeight, −8, +8)` where `edge = delta × 100`.
- **Mechanical:** `clamp(edge × 1.15, −8, +8)`.

The four are summed and clamped to ±14. Statistical labels show the raw rate, game count and confidence; mechanical labels name the ability and the interaction. If a curated mechanical edge is missing, capability rules may supply one, at lower strength.

### 3.2 Synergy component

For up to three synergy/combo items:

```text
each = clamp(edge × 0.8, 0, 7)
total = clamp(sum, 0, 14)
```

Curated pair edges are `strength × 2` (2–6). Curated multi-hero combos have edge 5. Modelled edges are `strength × 2`. No statistical allied rate is used because none exists in the shipped data. Synergy is always labelled `curated` or `modelled`.

### 3.3 Role component

Hero profiles contain a 0–1 comfort weight for each position. A weight ≥0.5 is a *natural* fit; below that the pick is off-role and the score term is `rolePoints − 5`, so the displayed reason weight and the actual score contribution are the same (negative) number:

| Weight | Role score | rolePoints (×1.1) | Score term |
|---:|---:|---:|---:|
| ≥1.0 | 10 | 11.0 | +11.0 |
| ≥0.5 | 7 | 7.7 | +7.7 |
| ≥0.25 | 4 | 4.4 | −0.6 |
| below 0.25 | 1 | 1.1 | −3.9 |

Positions are not hardcoded to one role; a hero can be viable in several.

### 3.4 Composition gap component

Each of the 16 trait dimensions has a weight map, a cap and a target; a 17th displayed dimension, damage balance, is computed from the physical/magical share instead (below). A hero's raw contribution is:

```text
raw = Σ (trait.strength × dimension.weight[trait])
```

The team dimension value uses a saturating curve so five heroes carrying the same trait do not all read 100:

```text
value = 100 × (1 − 0.5 ^ (raw / (cap × 0.55)))
```

For a candidate, only dimensions below their target contribute:

```text
gapRatio = clamp(raw / cap, 0, 1)
fill     = gapRatio × (target − current) / target × 3.2
```

The fill values are summed and clamped to 0–14. Dimensions and targets:

| Dimension | Cap | Target | Main weights |
|---|---:|---:|---|
| Initiation | 10 | 55 | initiation 3, catch 2, mobility 1 |
| Reliable disable | 9 | 55 | reliableDisable 3, softDisable 1 |
| Save / protection | 10 | 45 | save 3, heal 2, dispel 1 |
| Teamfight | 12 | 55 | teamfight 3, counterInitiation 2, initiation 1 |
| Burst damage | 10 | 45 | burstMagic 2, burstPhysical 2 |
| Sustained damage | 12 | 45 | sustainedPhysical 3, scaling 1 |
| Wave clear | 9 | 45 | waveClear 3 |
| Tower pressure | 9 | 40 | towerPressure 3, summons 1 |
| Roshan | 9 | 30 | roshan 3, sustain 1 |
| Catch | 10 | 45 | catch 3, mobility 1, softDisable 1 |
| Front line | 9 | 45 | frontline 3, sustain 1 |
| Sustain | 9 | 40 | sustain 3, heal 2 |
| Scaling | 9 | 50 | scaling 3 |
| Lane pressure | 9 | 40 | lanePresence 3 |
| Mobility | 9 | 35 | mobility 3, global 1 |
| Objective control | 12 | 40 | towerPressure 2, roshan 2, summons 1, waveClear 1 |
| Damage balance | — | — | physical/magical share balance |

Damage balance is `100 − |physicalShare − magicalShare| × 100`, with mixed heroes contributing half to each share. It is a descriptive index, not a probability.

### 3.5 Lane component

The lane model maps positions to lanes: safe = P1+P5, mid = P2, off = P3+P4. It compares the candidate (plus one ally in the lane if present) against enemy heroes assigned to the opposing lane.

```text
laneScore = 50
          + (ownPresence − enemyPresence) × 2.4
          + (ownSustain − enemySustain) × 2.2
          + (ownDisable − enemyDisable) × 1.6
          + 3 if own ranged and all enemy melee
          − 3 if all own melee and any enemy ranged
          + clamp(sampleEdge × 7, −8, +8)
          + Σ capabilityEdge × 0.35
```

The mechanical term uses only capability-derived edges. Curated mechanical counters are already present in the counter evidence that feeds this lane comparison, so including them again would double-count the same interaction.

It is clamped to 5–95 and labelled **Favourable / Slight edge / Even / Slight deficit / Difficult**. Only the delta from 50 contributes to Draft Fit: `clamp((laneScore − 50) × 0.22, −7, +7)`. The UI calls this a modelled lane outlook, not observed lane outcomes.

### 3.6 Meta component

```text
metaPoints = clamp((pubRate − 0.5) × 100 × 0.7, −3, +3) × confidenceWeight
```

It is small by design. A hero can win the meta and still be a bad contextual pick.

### 3.7 Anti-synergy penalty

The engine computes findings for the current allies and for allies + candidate, then charges only the **severity increase** per finding label (a label the allies already carry at medium that escalates to high still penalizes the escalation):

| Severity | Penalty |
|---|---:|
| High | 5 |
| Medium | 3 |
| Low | 1.5 |

Each escalated/new label charges `penalty(new) − penalty(previous)`. An additional 1 point is added if any label escalated at all. The total is clamped to 12. Findings include curated friction pairs, greedy timing overlap, single-target concentration, missing reliable disable, missing engage, missing save, missing frontline, missing wave clear, duplicate positions and unassigned positions. Each finding includes a compensation note; a problematic combination is not declared objectively bad.

### 3.8 Rank and patch handling

- A non-default rank selection adds a 1.2 penalty and a reason stating that the shipped sample is all-ranks. It also downgrades confidence.
- An analysis-context patch different from the verified game patch (`DATASET.gamePatch`) adds a 2-point penalty and a reason that patch-sensitive mechanics are unverified. It also downgrades confidence. There is no patch selector in the UI — the context normally always carries the verified game version, and the rolling-statistics caveat is shown permanently instead of behind a toggle.
- The bracket selector does not filter the data. Pretending otherwise would be false precision.

---

## 4. Worst picks

Both lists come from one `EvaluationPool` and one `rankCandidates` pass: composition dimensions and anti-synergy labels are computed once per board update instead of once per candidate. The weakest recommendations use the same evaluation, sorted ascending. They are contextual: each card shows the strongest negative reason (unfavourable sample, role mismatch, lane deficit, anti-synergy, missing composition fit) and the same confidence. The UI does not display a universal "bad hero" list.

## 5. Ban recommendations

Bans are a separate projection, not the inverse of Draft Fit:

```text
banScore = 50
         + Σ clamp(delta × 100 × 1.2 × confidenceWeight, −8, +8)  // per our hero
         + Σ mechanical edges against our heroes                  // ability threat
         + Σ top-2 candidate synergies with their heroes × 0.7
         + Σ completed-combo credit clamp(edge × 0.7, 0, 5)       // combos the
           // candidate would complete for their team count in full
         + meta term clamp(delta × 100 × 0.8, −2, +4)             // asymmetric:
           // a strong meta hero is a better ban than a weak one is a safe pass
```

It is clamped to 1–99. Reasons name the threatened hero and the evidence. Ban confidence is derived from the favourable statistical backing the same way as pick confidence (≥3 samples ≥30 games with a maximum ≥200 → `strong`; ≥1 sample ≥30 with a maximum ≥80 → `moderate`; any other reason → `limited`; no reasons → `insufficient`), then downgraded for bracket/context-patch mismatch. It is not capped at `limited`, but a ban remains a counterfactual: the engine estimates what the candidate could do, not what it observed. Pick-rate and contest probability are not modelled, so a "best ban" is not claimed to be the ban the opponent would actually make.

## 6. Draft Advantage

Draft Advantage is a comparative heuristic for the board bar:

```text
compositionAvg = average of initiation, disable, save, teamfight,
                 waveClear, frontline, sustain, scaling
compositionScore = compositionAvg                       // full 5-hero side
                 = clamp(50 + (compositionAvg − 50) × (heroes/5)^0.55, 0, 100)
                                                        // partial side: interpolated
                                                        // around the neutral 50

statPoints       = Σ over compared pairs (sample delta × 100 × confidenceWeight)
mechanicalPoints = Σ over compared pairs (mechanical edge × 0.5)
pairCount        = heroes × enemies                     // ALL compared pairs
matchupIndex     = clamp(50 + ((statPoints + mechanicalPoints) / pairCount) × 0.8, 0, 100)
                   // 50 when pairCount is 0

synergyIndex   = clamp(50 + (Σ pair synergy edges / ally pair count) × 1.8, 0, 100)
sideIndex      = compositionScore × 0.45 + matchupIndex × 0.35 + synergyIndex × 0.20
```

Statistical and mechanical points share one denominator — the number of compared pairs, not the number of pairs that happened to have a sample. Dividing mechanical points by only the sampled-pair count would inflate sparse-stat matchups by `pairs / sampledPairs`; averaging over all compared pairs keeps the index a per-pair average of the available evidence.

An empty side is 50, and a partial side facing an empty opponent is floored at 50 so coverage alone never scores it below the empty side. A difference under 3 is labelled "Even draft"; otherwise the leader is named. The bar normalises the two indices to a 100% share for display, but the underlying values are 0–100 and are not probabilities. The note under the bar states this explicitly.

**No Draft Win Probability is implemented.** A logistic squash of pairwise advantages was considered and rejected: it would be a heuristic dressed as a probability, and no holdout calibration, patch-aware training set or calibration curve is available. The product uses **Draft Fit** and **Draft Advantage** instead.

---

## 7. Validation and limitations

### What is tested

- The exact 24-action sequence and both first-pick mappings.
- Full draft completion, illegal actions, duplicates, undo/redo/reset.
- Quick replace/remove/position/side operations.
- All Pick phase caps and known bans.
- Share round-trips and malicious payload rejection.
- Matchup sample confidence bands and missing data.
- Composition, lanes, recommendations, worst picks, bans, bracket/patch warnings.
- Determinism for identical inputs (fixture state, fixed dataset).
- UI search, filters, keyboard focus, mobile tabs and share dialog.

### What is not validated

- **Calibration.** Draft Fit is not calibrated to observed win rates. No accuracy, log-loss, Brier score or reliability curve is claimed.
- **Holdout performance.** There is no trained model, so there is no train/validation/test split.
- **Causal effect.** A hero's measured win rate in games where it was picked is not the causal effect of picking it in this draft.
- **Population mix.** The sample is parsed public matches, all ranks, provider-controlled window. It may include modes and regions in proportions we cannot verify.
- **Double counting.** A hero can earn points for a statistical edge and a mechanical interaction that describe the same advantage. Bounds reduce, but do not eliminate, this.
- **Editorial profiles.** Capability strengths and hero positions are hand-authored. They can be wrong for unusual builds or a new patch.
- **Draft order effects.** Draft Advantage ignores who had first pick and the information advantage of last pick beyond the picks themselves.
- **Player skill.** No player, hero-pool or execution model is used. The tool cannot know whether you can play the recommended hero.
- **Mechanics after patches.** Curated notes are reviewed for game version **7.42a** (reviewed 2026-11-25, re-verified 2026-12-10), not automatically re-derived. There is no patch selector; the verified version and the rolling-statistics caveat are shown permanently. The matchup sample is a rolling multi-patch aggregate and is never relabelled as 7.42a-only.
- **Ban counterfactuals.** Ban scores are not validated against actual ban outcomes or opponent preferences.

These limitations are product constraints, not disclaimers to hide. The interface repeats the important ones next to the numbers they affect.
