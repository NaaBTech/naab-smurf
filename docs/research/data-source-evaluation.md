# Data source evaluation

Decision date: **2026-11-23**; 7.42 review: **2026-11-24**; 7.42a review: **2026-11-25**, re-verified **2026-12-10**. Sections below describe the evaluation as made; where a figure is the November snapshot it is labelled historical, and the current shipped snapshot is `naab-2026.12.17` (retrieved 2026-12-17, 128 heroes / 127 CM). Target: a static, client-side Dota 2 draft lab that can be deployed on ordinary shared hosting without an API key or a live backend.

## 0. Patch 7.42a checkpoint

Game version **7.42a** was released on **2026-11-24** (23:39 UTC). The complete official notes were reviewed on **2026-11-25** against the then 127-hero pool, curated ability names, mechanical counters, synergies, frictions and Captains Mode rules, and re-verified on **2026-12-10**. No draft-rule change was present. The only new draft-relevant interaction was Timbersaw's Reactive Armor gaining a stack from missed attacks; that interaction was added. No existing curated interaction was invalidated, so none was removed. Bex was added on 2026-12-09 (128 heroes, still 127 CM-enabled) with no numbered balance patch.

Historically, the first match-statistics snapshot was **`naab-2026.11.23`**, retrieved on **2026-11-23** for **7.42** (released 2026-11-18) — one day before 7.42a shipped. The currently shipped snapshot is **`naab-2026.12.17`**, retrieved on **2026-12-17**: OpenDota's `/heroes/{id}/matchups` and `heroStats` responses are rolling, unfiltered aggregates, so this pull mixes matches across 7.42 and 7.42a and cannot honestly be labelled 7.42a-only. The dataset therefore states the separation in the data dialog, the analysis footer (`7.42a · stats 7.42 rolling`) and the manifest (`patch`, `gamePatch`, `patchAlignment`). No 7.42a-only win rate is claimed.

Evidence is separated into three classes, mirrored in `dataset.json` and the UI:

| Class | Meaning | Example |
|---|---|---|
| Statistical | Observed directional outcomes with game counts and intervals | "53.2% over 62 games, limited confidence" |
| Curated synergy | Editorially reviewed hero combination, not a win rate | "Fatal Bonds + Juxtapose" |
| Mechanically inferred | Qualitative ability interaction checked against the patch notes | "Silence interrupts a channelled escape" |

A data audit on 2026-11-24 found and fixed invalid hero slugs (Clockwerk → `rattletrap`, Anti-Mage → `antimage`), a removed ability reference (Techies Remote Mines → M.A.D.) and generic synergy labels that were replaced with real ability names. `src/data/mechanics.test.ts` now guards those invariants.

## 1. Requirements

The draft engine needs four different kinds of input, and they should not be conflated:

1. **Hero metadata** — stable IDs, names, aliases, attributes, attack type, roles, Captains Mode availability and portraits.
2. **Hero-level performance** — a baseline public win rate and pick count, with a visible population and patch stamp.
3. **Pairwise outcomes** — hero A versus hero B, directional, with a game count. Needed for statistical counters.
4. **Mechanics and capabilities** — abilities, dispels, BKB interaction, saves, break, detection and similar facts. These are not win rates.

Allied-pair synergy is a fifth requirement. It is desirable but must not be fabricated if the selected provider does not expose it.

Additional constraints:

- No private key in browser JavaScript.
- No browser calls to a provider on every draft interaction.
- A reproducible static dataset with a patch and retrieval timestamp.
- Public, attributable data whose terms permit the intended use.
- Reasonable request volume at build time; no scraping of a site that forbids it.

---

## 2. Providers evaluated

### OpenDota — selected for the initial release

**Endpoints used**

| Endpoint | Used for |
|---|---|
| `/api/constants/heroes` | Roster, IDs, localized names, aliases, attributes, attack type, roles, CM flag, image paths |
| `/api/constants/hero_abilities` | Ability keys per hero |
| `/api/constants/abilities` | Ability display names |
| `/api/heroStats` | Public pick/win aggregates and separate professional counters |
| `/api/heroes/{hero_id}/matchups` | Directional hero-vs-hero games and wins |

**Observed strengths**

- Public, documented API; no key required for the free tier.
- 127 heroes in the roster at evaluation time (128 since Bex was added on 2026-12-09), including Captains Mode flags.
- Directional matchup records return `games_played` and `wins`, which allows a real sample count and interval rather than a bare percentage.
- Hero stats separate public and professional fields, so professional picks do not have to be merged into public matchups.
- Constants include aliases, which materially improves search.
- The free tier is sufficient for a periodic offline refresh. The published limits at review were 60 calls/minute and 3,000 calls/day without a key; a key raises the limits. The fetch script sleeps 1.1 seconds between matchup calls and caches every response, so a full refresh is resumable.
- OpenDota is an open-source project; the API is widely used by community tools.

**Observed limitations**

- **No allied-pair win rate endpoint.** `matchups` is hero versus opponent. There is no defensible way to derive "these two allies win together" from it. NaaB Smurf therefore does **not** claim statistical synergy.
- **No reliable rank-bracket split** in the public data used here. The free `/matchups` endpoint does not expose a bracket dimension in the shipped pipeline. Bracket selection is an explicit uncertainty downgrade, not a hidden filter.
- **No patch split.** The provider does not stamp each matchup row with a patch. The dataset is stamped with the patch that was live at retrieval; old rows may include matches from earlier patches. This is stated in the UI.
- **The exact rolling window is not documented** for `/heroes/{id}/matchups`. The dataset page says "recent parsed public matches" and does not pretend to know more.
- **Pairwise samples are thin.** In the 2026-11-23 snapshot analysed here: 15,962 directions, 941,350 total directional game records (a sum across pairs, not a count of unique matches), median 40 games per direction, 6,138 directions under 30 games, only 122 directions at ≥300 games. (The currently shipped `naab-2026.12.17` snapshot has 15,982 directions and 869,150 directional games; the thin-sample conclusion is unchanged.) A raw percentage without a count would be misleading.
- **Parsed-match coverage** is a subset of all Dota matches, not the complete population. OpenDota's parsed sample is not the same as STRATZ's full-pub processing. The population string says "parsed public matches reported by OpenDota".
- No position-by-matchup split, no lane data and no reliable per-patch ability metadata beyond constants.

**Why selected**

It is the only evaluated source that provides directional pairwise counts and a clean public hero roster with no secret, in a form that can be baked into static JSON. It also leaves professional data clearly separated. The thin samples are handled explicitly rather than hidden.

### STRATZ — best future upgrade, not used in this release

**Observed capabilities**

- GraphQL API with hero statistics, match data and hero-vs-hero matchup objects that can include **with** (allied) and **vs** (enemy) rates.
- Rank bracket filters, position data and much denser public-game coverage than OpenDota's parsed matchup endpoint.
- Free default token after Steam sign-in; higher individual/multi-token tiers by application. Rate limits are tiered per second/minute/hour/day.

**Why not used now**

- A token is required and must never ship in frontend code. Using it at build time is possible, but the generated dataset would then depend on a private credential in CI and on the token's terms.
- Schema and rate-limit management add complexity disproportionate to the first release.
- Allied synergy would need its own validation, confidence treatment and UI language; simply adding a second provider would mix populations without explaining it.
- Licensing and attribution for a commercial deployment need review.

**Recommended next step:** add a STRATZ adapter that produces an *additional* versioned dataset for bracket-specific `with` and `vs` data, never silently merging it with the OpenDota sample. Keep provider, window, bracket and token scope in the dataset metadata.

### Dota2ProTracker — useful meta context, not a draft data source

- Strong for high-MMR and professional pick/ban meta, roles and trends.
- No public draft-pair API identified; website terms do not authorize bulk scraping.
- Could inform a future "pro meta" card or a manually curated patch note, but it cannot replace pairwise matchup counts. Not used.

### Dotabuff — not suitable for automated ingestion

- Rich hero and matchup pages, but proprietary presentation and no public draft API suitable for this product.
- Scraping would violate the intended use and is not implemented.
- Not used.

### DotaPulse — situational, not selected

- Useful meta and trend presentation.
- No verified public API or data licence suitable for a static dataset build in this review.
- Not used.

### Valve game files / VPK — authoritative for mechanics, not for outcomes

- The correct source for ability behaviour (BKB pierce, dispel, break, targeting, cooldowns) if mechanically parsed and versioned.
- Extraction and parsing require tooling and ongoing patch maintenance.
- NaaB Smurf's mechanical notes are **curated editorial content**, not an automated VPK extraction. They are labelled as curated in the UI and in the dataset limitations.
- Future work can add a VPK-derived ability table and diff it against the curated notes at each patch.

### Steam CDN — images

Hero portraits (typically `256×144`) and icons (typically `32×32`) are downloaded from Valve's Steam CDN and self-hosted. This avoids third-party image requests at runtime and makes the static build self-contained. Hero imagery belongs to Valve and is used for identification; the non-affiliation notice is repeated in the UI and README.

---

## 3. Feature-to-source matrix

| Feature | Source | Kind | Confidence treatment |
|---|---|---|---|
| Hero roster, aliases, attributes, CM flag | OpenDota constants | Reference data | Versioned with dataset; no interval |
| Hero portrait/icon | Valve Steam CDN | Asset | Attribution; self-hosted |
| Public baseline win rate | OpenDota `heroStats` | Statistical | Pick-count bands; shown with patch |
| Professional pick/win | OpenDota `heroStats` pro fields | Statistical, separate | Never blended into public matchup rate |
| Directional counter | OpenDota `matchups` | Statistical | ≥5 games required; Wilson CI; shrink; count shown |
| Allied synergy | Curated + capability model | Modelled/curated | Never called statistical |
| Multi-hero combo | Curated | Curated | Ability names and execution/risk shown |
| Mechanical counter | Curated + capability rules | Curated/modelled | Ability named; patch caveat |
| Role fit | Editorial hero profiles | Modelled | Explained as natural/off-role |
| Lane outlook | Editorial profiles + pairwise sample | Modelled/statistical | Score labelled modelled; sample count in note |
| Composition | Editorial capability traits | Modelled | Formula documented; not scouted data |
| Ban threat | Pairwise + mechanics + their synergy + meta | Mixed | Confidence capped at limited |
| Patch state | Dataset metadata (no patch selector — it was removed) | Metadata | Informational chips; internal context mismatch warns + downgrades |
| Rank state | Dataset metadata (`all-ranks`) | Metadata | Bracket selection lowers confidence |

---

## 4. Data quality and versioning rules

Every generated dataset carries:

- `id` (date-based), `patch`, `patchReleased`, `generatedAt`, `sourceRetrievedAt`.
- `datasetVersion` (the public version; currently `naab-2026.12.17`), `lastUpdated`, `patchVerifiedAt`, `patchNotesUrl`.
- `patchAlignment`, `metaCaveat` and the three `evidenceClasses` entries.
- `provider`, `providerUrl`, `sourceUrls`.
- `rankScope`, `population`, `matchupWindow`, `metaPopulation`, `proPopulation`.
- Counts: heroes, CM heroes, matchup tables, directions, total games, pairs ≥50.
- `limitations` and `attribution`.

Rules enforced by the product:

1. If the user selects a bracket different from `all-ranks`, the UI states that no bracket split is shipped and lowers recommendation confidence by one band.
2. There is no patch selector: the UI shows the verified game version and the rolling statistics patch as informational chips. Internally, an analysis context whose patch differs from the verified game patch (`DATASET.gamePatch`, e.g. from an old share payload) warns that mechanics may be unverified and lowers confidence.
3. A matchup with fewer than 5 games is **not displayed as a sample** at all. A 5–29 game sample is `insufficient`, 30–99 `limited`, 100–299 `moderate`, 300+ `strong`.
4. A recommendation with no enemy picks is labelled `insufficient` and is clamped to a narrower score range; no matchup claim is made in the blind phase.
5. Professional and public populations are never merged. Pro rates are displayed only with their own label and are not used in the recommendation formula.
6. The exact provider window is not invented. Where unknown, the UI says the window is provider-controlled and does not publish it.

## 5. Attribution and legal review

- Match statistics: **OpenDota**, linked in the footer and the data dialog.
- Hero names and imagery: **Valve Corporation**; independent fan project; no Valve endorsement implied.
- The hero uses a CC0-1.0 vector tracing of the official Dota 2 mark from Simple Icons; Dota 2 and the Dota 2 logo are Valve trademarks. No Valve-issued license or endorsement is claimed, and the mark is used for identification in an unofficial, non-commercial fan project. The NaaB Smurf crest is an original separate site brand mark. See [docs/design/brand-and-hero.md](../design/brand-and-hero.md).
- Before monetization, review:
  - Valve's current fan-content and trademark terms (the fan-art permission is generally non-commercial; commercial use needs separate permission).
  - OpenDota's current API terms, rate limits and attribution requirements.
  - STRATZ terms if a future adapter is added.
  - Font licences (Inter and Space Grotesk are self-hosted OFL fonts).
- No provider API key is present in the production bundle or repository.

## 6. Decision record

**Adopt OpenDota for v1**, accept its thin pairwise sample and missing allied/rank splits, and make those limitations first-class UI. **Do not** claim statistical synergy or bracket-specific evidence. **Do not** merge STRATZ, pro or unparsed populations to make the numbers look denser. **Plan** a STRATZ adapter as an explicitly separate, versioned dataset with its own confidence treatment.
