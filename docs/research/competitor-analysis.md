# Competitor analysis — Dota 2 draft tools

Research date: **2026-11-23**. Game patch referenced by the market at that time: **7.42** (released 2026-11-18). Patch **7.42a** was released after this research (2026-11-24, 23:39 UTC); NaaB Smurf's compatibility with it is recorded in the testing report.

This review used public product pages, methodology pages and live tool interfaces. No paid plans were purchased and no accounts were created. Some pages are client-rendered; where a feature could not be verified, it is marked **not verified** rather than inferred. Dota Den was not consistently reachable during the review, so its row is based only on public descriptions and is kept short.

The goal is not to reproduce any competitor. It is to identify what is already commoditised, where the market's explanations are weak, and where NaaB Smurf can be meaningfully different.

---

## 1. Comparison table

| Product | Draft simulation | Recommendations | Data / methodology | Rank / patch handling | Distinctive strengths | Observed weaknesses / opportunities |
|---|---|---|---|---|---|---|
| **DotaPicks** (dotapicks.com) | Full 24-turn CM simulator, first/second pick, five positions, bot at three levels | Counter picker, team analyser, tier lists, hero pages, ban/pick advice, post-draft grade and "costliest moves" | STRATZ for hero-vs-hero and hero-with-hero advantage, hero positions; OpenDota IDs; bracket-split; calibrated win-chance model on 341,947 ranked matches (Oct 2026 snapshot) | Explicit bracket selector; all ranks plus four brackets; daily updates; patch shown on site | Very complete feature surface; real allied synergy data; rank splits; calibrated model page; accounts and saved pools; multilingual; draft links | Win chance and letter grade compress uncertainty into a single confident number; calibration is not fully reproducible from the public page; accounts and social features expand scope beyond a static tool; mechanical reasoning can be buried under percentages. **NaaB Smurf opportunity:** no account, explicit evidence chain, no pseudo-probability. |
| **EZDoto** (ezdoto.com/draft) | 24-step CM; solo-ranked rounds (support duo, early core, last pick) | Counter suggestions, per-hero counter guides, phase-aware scoring, win-probability tracker | Game files (VPK) for ability metadata; LLM ("V4 engine") classifies mechanics (BKB pierce, dispel, channel, target type); uses mechanical counters ahead of win rate | Patch 7.42 labelled live; solo-ranked scenario phases rather than a bracket selector on the draft page | Strong mechanical framing; solo-ranked phases are closer to a real player's information than a full board; opens suggestions into explanations | LLM-generated mechanic classifications need independent verification and versioning; win-probability tracker can overstate certainty; full CM plus multiple modes increases surface area. **NaaB Smurf opportunity:** human-audited curated mechanics, visible sample confidence, explicit "modelled vs statistical". |
| **Dota Drafts** (dotadrafts.com) | Picks and bans, CM or free mode, live update after every step | Smart suggestions weighted to synergy/counters, hero-pool filter, counter analysis, item builds by timing, meta page | High-bracket meta (Divine+ shown), win-chance model; data source not fully documented on the landing page | Shows "Patch 7.41d · Divine+" on the public page at review time | Clear live workflow; item builds are a practical differentiator; multilingual; pool filter | Public page was on 7.41d while the market was on 7.42; live win chance again presents a forecast; no visible sample-size treatment on the landing page. **NaaB Smurf opportunity:** patch mismatch is surfaced everywhere; no win forecast; static and current. |
| **Dota Terminal** (dotaterminal.com/draft) | Draft board, five positions, dual recommendation tables; no full CM sequence on the draft page | Per-hero counter, synergy and total columns; ban/comp insights; lane pages | Every ranked match from the last 48 hours; pairwise only; head-to-head win rate minus base win rate; teammate pair rate minus average baselines; logistic squash to a "win probability" | Current patch label; no bracket split visible in the reviewed draft page | Unusually transparent baseline adjustment; terminal-style high-density UI; useful composition pages | 48-hour window is volatile and can be thin for rare pairs; window not combined with bracket; "win probability" assumption of pairwise independence is stated but still easy to misread; no CM sequence. **NaaB Smurf opportunity:** explicit shrinkage/CIs, sample counts, bracket caveat, complete CM. |
| **DotaPickr** (dotapickr.com) | Trainer scenarios and draft board; not a full CM sequence in the reviewed trainer | OpenDota matchups, role and lane viability, pool filter, daily challenge, leaderboard | Live OpenDota public ranked data; recent ~30 days; Steam sign-in for saved pool/history | Recent ranked window; role-first rather than bracket-first | Training loop with hidden recommendations; leaderboard/daily challenge; role and lane framing; free core tool | Steam account requirement for saved features; statistical focus with less mechanical explanation; trainer is not a full draft simulator. **NaaB Smurf opportunity:** no login, full CM, richer explanation, private local use. |
| **Dota Den** (dota-den.com/draft) | Reported CM board, AI captain, practice and shareable drafts | AI captain and draft validation | Not verified — site not consistently reachable during review | Not verified | Reported low-friction practice and sharing | Cannot verify methodology, data freshness or sample handling. **NaaB Smurf opportunity:** publish the rules, dataset stamp and limitations up front. |

Additional reference: **d2pt.net/drafter** was reviewed as a market signal. It presents a CM/Turbo drafter with explicit "recommendation scope is limited", patch/bracket warnings and a statement that a reliable win probability is unavailable. That is close to NaaB Smurf's honesty posture, but it is a different interface and data scope.

---

## 2. Real UX patterns worth learning from

1. **A board is the product.** The strongest tools put two five-slot lineups and a turn/phase indicator at the visual centre. Recommendations are secondary until there is context.
2. **Role and lane filters are expected.** "Best hero" without a position is not actionable. Every serious tool exposes P1–P5 and often lane viability.
3. **One-click suggestions.** Users expect to add a recommended hero directly to the correct side/slot. A read-only ranking feels like a report, not a workbench.
4. **Copy draft link.** Sharing is standard in CM tools. Link payloads are usually compact and client-side.
5. **Rank selector is table stakes.** Even when data is all-ranks, a selector that silently uses the same data is worse than one that explains the limitation.
6. **Patch labels build trust.** The best products show the patch and update date near the tool, not only on an About page.
7. **Expandable reasons.** Leading tools let users open a recommendation. The market is moving from a single number toward "show calculation".
8. **Density is acceptable on desktop, not on mobile.** Most competitors present a dense desktop grid; mobile often becomes a long scroll or a set of drawers.
9. **Color is used for side and verdict.** Radiant/Dire hue, green/red edges and ban desaturation are common. Color-only encoding remains a recurring accessibility problem.
10. **Practice loops increase retention.** Bot drafts, daily challenges, grades and "costliest moves" turn a calculator into a trainer.

## 3. What the market does well

- **Real data at scale.** STRATZ-based tools can show allied synergy and bracket splits that OpenDota's public matchup endpoint cannot.
- **Mechanical framing.** EZDoto's emphasis on BKB, dispels, break and saves is more useful to experienced players than a raw win rate.
- **Complete CM order.** DotaPicks and EZDoto both model 24 actions and first/second pick, validating that this is the baseline expectation.
- **Onboarding through scenarios.** EZDoto's solo-ranked rounds and DotaPickr's trainer reduce the blank-board problem.
- **Transparent methodology pages.** DotaPicks and Dota Terminal explain at least part of their model. This is now a trust requirement.
- **Sharing and saved drafts.** Links and accounts make drafts reusable; links alone are enough for a static product.

## 4. Recurring weaknesses and unmet needs

1. **A single number hides disagreement.** A composite "win chance" can rise because of meta win rate while the lane matchup is bad. Users cannot see the trade-off without opening details.
2. **Small samples are often invisible.** A 55% edge over 12 games can sit beside a 52% edge over 4,000 games with equal visual weight. Some tools scale by sample, but few show the interval and the count in the same view.
3. **Statistical and mechanical evidence are blended.** A hero can be recommended because of a real ability interaction or because of a correlation in public matches; the user often cannot tell which.
4. **Allied synergy is claimed without allied data.** OpenDota-based tools frequently present "synergy" without disclosing that they are modelling it. This is an integrity gap.
5. **Rank filters are cosmetic.** A selector that does not change the underlying sample is worse than no selector. The UI should say "all-ranks sample" when that is the truth.
6. **Patch drift.** A tool showing last patch's numbers without a prominent warning can mislead after a mechanic change. Dota Drafts was visibly behind at review time.
7. **Worst picks are missing.** Most tools rank good picks but do not explain which heroes would be actively harmful in this context, or why.
8. **Ban advice is generic.** A top-meta ban list is not contextual. Few tools connect a ban to the player's own cores and lane plan.
9. **Mobile is an afterthought.** Dense three-column layouts collapse into unusable stacks; hero search and analysis are often separated by several screens.
10. **Win probability overreach.** A logistic squash of pairwise advantages is not a trained, calibrated probability. Presenting it as one invites false confidence.

## 5. Opportunities for NaaB Smurf

| Opportunity | Product response |
|---|---|
| Explainability as the product, not a tooltip | Every recommendation opens into weighted reasons with evidence labels: statistical, curated, modelled. |
| Honest uncertainty | Per-direction game counts, Wilson 95% intervals, empirical-Bayes shrinkage, four confidence bands, bracket downgrade and patch-mismatch downgrade. |
| Separate evidence kinds | Statistical matchup, mechanical answer, synergy, role fit, lane model, composition gap and meta are distinct in both scoring and copy. |
| No fake probability | "Draft Fit" and "Draft Advantage" are named as heuristics; the UI repeatedly states they are not win probability. |
| Contextual bans and worst picks | Ban threats are computed against the user's current cores; weakest picks show the negative reason, not a universal tier. |
| A real mobile workbench | Board / Heroes / Analysis bottom tabs, sticky target, large tap targets, drawer-like panels instead of a shrunken desktop grid. |
| Static and private | No account, no server, no analytics, no API key in the browser. Drafts stay in the URL or localStorage. |
| Patch integrity | Dataset stamp is visible; selecting another patch adds a warning and lowers confidence. |
| Memorable identity | Original animated emblem and particle field rather than a copied Valve mark. |
| WordPress-subdirectory deployability | Absolute build base (`/draft/`) with history routing, static query shares, and a directory-scoped `.htaccess` SPA fallback. (Supersedes an earlier relative-base/hash-routing design; relative bases break asset resolution on refresh at nested routes.) |

## 6. Recommended differentiation (and what not to copy)

**Do not** copy competitor win-probability grades, bot difficulty ladders, account systems, item-build pages, tier-list content or multilingual UI in this release. Those are either out of scope or require data and validation we do not have.

**Do** compete on the quality of the explanation and the integrity of the uncertainty:

- A recommendation must answer "why this hero, why now, and how much do we actually know?"
- A low-confidence favourable matchup must not look like a high-confidence one.
- A ban must name the threat it removes.
- A weak pick must name the reason it is weak in this draft, not claim the hero is bad.
- The complete CM sequence and an honest All Pick model must be correct before adding more modes.

The intended position is: **the draft workbench for players who want to understand the call, not just receive a score.**
