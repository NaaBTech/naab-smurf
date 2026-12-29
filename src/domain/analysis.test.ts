import { describe, expect, it } from 'vitest';
import { HEROES, HERO_BY_SLUG, DATASET, heroProfile } from '../data';
import {
  analyzeAntiSynergy,
  banRecommendations,
  compositionFor,
  rankCandidates,
  countersAgainst,
  draftAdvantage,
  downgradeConfidence,
  matchupSample,
  mechanicalCountersFor,
  recommendPicks,
  teamAnalysis,
  worstPicks,
  type AnalysisContext,
} from './analysis';
import { createDraftState, executeCommand, type DraftState } from './draft';

const hero = (slug: string) => {
  const found = HERO_BY_SLUG.get(slug);
  if (!found) throw new Error(`Missing test hero ${slug}`);
  return found;
};

function add(state: DraftState, side: 'radiant' | 'dire', slug: string, slot?: number): DraftState {
  const result = executeCommand(state, {
    type: 'pick',
    side,
    heroId: hero(slug).id,
    slot,
  });
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

function expectOkState(result: ReturnType<typeof executeCommand>): DraftState {
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

function quickDraft(
  radiant: string[],
  dire: string[],
): DraftState {
  let state = createDraftState('quick', 'radiant');
  radiant.forEach((slug, index) => {
    state = add(state, 'radiant', slug, index);
  });
  dire.forEach((slug, index) => {
    state = add(state, 'dire', slug, index);
  });
  return state;
}

const context: AnalysisContext = { rank: 'all', patch: DATASET.gamePatch };

describe('statistical matchup evidence', () => {
  it('returns a sample with games, a confidence band and a shrunk estimate', () => {
    const sample = matchupSample(hero('antimage').id, hero('medusa').id);
    expect(sample).not.toBeNull();
    expect(sample!.games).toBeGreaterThan(0);
    expect(sample!.rate).toBeGreaterThanOrEqual(0);
    expect(sample!.rate).toBeLessThanOrEqual(1);
    expect(sample!.low).toBeLessThanOrEqual(sample!.high);
    expect(sample!.smoothed).toBeGreaterThan(0);
    expect(sample!.smoothed).toBeLessThan(1);
    expect(['strong', 'moderate', 'limited', 'insufficient']).toContain(sample!.confidence);
  });

  it('returns null instead of fabricating a missing pair', () => {
    expect(matchupSample(1, 999_999)).toBeNull();
  });

  it('separates mechanical evidence from statistical evidence', () => {
    const mechanical = mechanicalCountersFor(hero('silencer'), [hero('storm_spirit')]);
    expect(mechanical.length).toBeGreaterThan(0);
    expect(mechanical[0].kind).toBe('mechanical');
    expect(mechanical[0].detail).toMatch(/Global Silence|Ball Lightning|silenc/i);
    const evidence = countersAgainst(hero('silencer'), [hero('storm_spirit')]);
    expect(evidence.some((item) => item.kind === 'statistical')).toBe(true);
    expect(evidence.some((item) => item.kind === 'mechanical')).toBe(true);
  });

  it('downgrades confidence by discrete bands', () => {
    expect(downgradeConfidence('strong')).toBe('moderate');
    expect(downgradeConfidence('limited')).toBe('insufficient');
    expect(downgradeConfidence('insufficient')).toBe('insufficient');
  });
});

describe('composition and lane analysis', () => {
  it('does not report a full damage balance for an empty lineup', () => {
    const empty = compositionFor([], 'radiant');
    expect(empty.dimensions.find((dimension) => dimension.key === 'damageBalance')?.value).toBe(0);
    expect(empty.identities).not.toContain('Strong damage balance');
  });

  it('exports damage mix shares that partition the lineup and sum to 100', () => {
    const byDamage = (kind: 'physical' | 'magical' | 'mixed') => {
      const found = HEROES.find((candidate) => heroProfile(candidate).damage === kind);
      if (!found) throw new Error(`No ${kind} hero in roster`);
      return found;
    };
    const composition = compositionFor([byDamage('physical'), byDamage('magical'), byDamage('mixed')], 'radiant');
    expect(composition.damageMix.physical + composition.damageMix.magical + composition.damageMix.mixed).toBe(100);
    expect(composition.damageMix.mixed).toBe(33);

    const soloMixed = compositionFor([byDamage('mixed')], 'radiant');
    expect(soloMixed.identities).not.toContain('Strong damage balance');
  });

  it('flags greedy overlap and missing reliable disable', () => {
    const heroes = ['antimage', 'medusa', 'spectre', 'terrorblade', 'phantom_assassin'].map(hero);
    const composition = compositionFor(heroes, 'radiant');
    expect(composition.dimensions.every((dimension) => dimension.value >= 0 && dimension.value <= 100)).toBe(true);
    expect(composition.damageMix.physical).toBeGreaterThan(50);
    expect(composition.antiSynergy.some((finding) => finding.label === 'Greedy timing overlap')).toBe(true);
    expect(composition.antiSynergy.some((finding) => finding.label === 'No reliable disable')).toBe(true);
    expect(composition.needs.length).toBeGreaterThan(0);
  });

  it('produces lane outlooks when both sides have assigned positions', () => {
    const state = quickDraft(
      ['antimage', 'storm_spirit', 'mars', 'crystal_maiden', 'silencer'],
      ['medusa', 'puck', 'axe', 'dark_willow', 'oracle'],
    );
    const analysis = teamAnalysis(state, 'radiant');
    expect(analysis.lanes.length).toBeGreaterThan(0);
    expect(analysis.lanes.every((lane) => lane.score >= 0 && lane.score <= 100)).toBe(true);
    expect(analysis.lanes.every((lane) => lane.notes.length > 0 || lane.label.length > 0)).toBe(true);
    expect(analysis.openPositions).toHaveLength(0);
  });

  it('identifies anti-synergy with compensating advice', () => {
    const findings = analyzeAntiSynergy(['antimage', 'medusa', 'spectre', 'terrorblade', 'phantom_assassin'].map(hero));
    expect(findings.length).toBeGreaterThan(0);
    expect(findings.every((finding) => finding.compensation.length > 0)).toBe(true);
  });
});

describe('recommendations', () => {
  it('ranks available heroes with reasons and does not call the score a win probability', () => {
    const state = quickDraft(['antimage', 'crystal_maiden'], ['storm_spirit', 'puck']);
    const picks = recommendPicks(state, 'radiant', context, { position: 3 });
    expect(picks.length).toBeGreaterThan(3);
    expect(picks.map((pick) => pick.score)).toEqual(picks.map((pick) => pick.score).sort((a, b) => b - a));
    expect(picks.every((pick) => pick.score >= 1 && pick.score <= 99)).toBe(true);
    expect(picks.every((pick) => pick.mainReason.length > 0)).toBe(true);
    expect(picks.every((pick) => pick.reasons.length > 0)).toBe(true);
    expect(picks.every((pick) => pick.suggestedPositions.length > 0)).toBe(true);
    expect(picks.some((pick) => pick.reasons.some((reason) => reason.kind === 'mechanical'))).toBe(true);
    expect(JSON.stringify(picks)).not.toMatch(/win probability/i);
  });

  it('is deterministic for the same state and context', () => {
    const state = quickDraft(['silencer'], ['storm_spirit']);
    const first = recommendPicks(state, 'radiant', context, { position: 4 }).map((pick) => [pick.hero.id, pick.score]);
    const second = recommendPicks(state, 'radiant', context, { position: 4 }).map((pick) => [pick.hero.id, pick.score]);
    expect(first).toEqual(second);
  });

  it('labels blind-phase recommendations as insufficient evidence', () => {
    const picks = recommendPicks(createDraftState('quick', 'radiant'), 'radiant', context, { position: 1 });
    expect(picks[0].confidence).toBe('insufficient');
    expect(picks[0].partial).toBe(true);
    expect(picks[0].evidenceSummary).toMatch(/no enemy picks/i);
    expect(picks[0].counters).toHaveLength(0);
  });

  it('downgrades confidence and explains a bracket filter with all-rank data', () => {
    const state = quickDraft(['antimage'], ['medusa']);
    const bracket = recommendPicks(state, 'radiant', { ...context, rank: 'divine-immortal' }, { position: 1 });
    expect(bracket[0].reasons.some((reason) => reason.text.includes('all-ranks'))).toBe(true);
    expect(['insufficient', 'limited', 'moderate']).toContain(bracket[0].confidence);
  });

  it('warns when the analysed patch is not the verified game version', () => {
    const state = quickDraft(['antimage'], ['medusa']);
    const picks = recommendPicks(state, 'radiant', { ...context, patch: '7.41f' }, { position: 1 });
    expect(
      picks[0].reasons.some((reason) =>
        reason.text.includes('Curated mechanics and draft rules are verified for 7.42a'),
      ),
    ).toBe(true);
  });

  it('returns contextual worst picks with negative reasons', () => {
    const state = quickDraft(['antimage', 'crystal_maiden', 'mars'], ['storm_spirit', 'puck', 'axe']);
    const worst = worstPicks(state, 'radiant', context, { position: 1 });
    expect(worst).toHaveLength(5);
    expect(worst.every((pick) => pick.mainReason.length > 0)).toBe(true);
    expect(worst[0].score).toBeLessThanOrEqual(
      recommendPicks(state, 'radiant', context, { position: 1 })[0].score,
    );
  });

  it('derives the best and worst reads from a single candidate pool', () => {
    const state = quickDraft(
      ['antimage', 'crystal_maiden', 'mars'],
      ['storm_spirit', 'puck', 'axe'],
    );
    const ranked = rankCandidates(state, 'radiant', context, { position: 1, limit: 10, worstLimit: 5 });
    const expectedPicks = recommendPicks(state, 'radiant', context, { position: 1 }).map((pick) => [
      pick.hero.id,
      pick.score,
    ]);
    const expectedWorst = worstPicks(state, 'radiant', context, { position: 1 }).map((pick) => [
      pick.hero.id,
      pick.score,
    ]);
    expect(ranked.picks.map((pick) => [pick.hero.id, pick.score])).toEqual(expectedPicks);
    expect(ranked.worst.map((pick) => [pick.hero.id, pick.score])).toEqual(expectedWorst);
    expect(ranked.picks[0].score).toBeGreaterThanOrEqual(ranked.worst[0].score);
  });

  it('suggests bans that threaten the current lineup', () => {
    const state = quickDraft(['antimage', 'crystal_maiden'], ['axe']);
    const bans = banRecommendations(state, 'radiant', context, 6);
    expect(bans).toHaveLength(6);
    expect(bans.map((ban) => ban.score)).toEqual(bans.map((ban) => ban.score).sort((a, b) => b - a));
    expect(bans.some((ban) => ban.reasons.length > 0)).toBe(true);
    expect(bans.every((ban) => ban.hero && ban.threatTo.length >= 0)).toBe(true);
    // Confidence describes the evidence: no reasons means no confidence, and a
    // reasoned ban is never reported as "insufficient".
    for (const ban of bans) {
      if (ban.reasons.length === 0) expect(ban.confidence).toBe('insufficient');
      else expect(ban.confidence).not.toBe('insufficient');
    }
  });
});

describe('Draft Advantage', () => {
  it('is explicitly a heuristic and handles incomplete drafts', () => {
    const empty = draftAdvantage(createDraftState('quick', 'radiant'), context);
    expect(empty.radiant).toBe(50);
    expect(empty.dire).toBe(50);
    expect(empty.complete).toBe(false);
    expect(empty.note).toMatch(/not a win probability/i);
    const state = quickDraft(
      ['antimage', 'storm_spirit', 'mars', 'crystal_maiden', 'silencer'],
      ['medusa', 'puck', 'axe', 'dark_willow', 'oracle'],
    );
    const advantage = draftAdvantage(state, context);
    expect(advantage.complete).toBe(true);
    expect(advantage.radiant).toBeGreaterThanOrEqual(0);
    expect(advantage.dire).toBeGreaterThanOrEqual(0);
    expect(advantage.label.length).toBeGreaterThan(0);
  });

  it('evaluates modelled pair synergies symmetrically regardless of pick order', () => {
    const forward = quickDraft(['magnataur', 'lina'], []);
    const reversed = quickDraft(['lina', 'magnataur'], []);
    const forwardSynergies = teamAnalysis(forward, 'radiant').synergies;
    const reversedSynergies = teamAnalysis(reversed, 'radiant').synergies;
    expect(forwardSynergies.length).toBeGreaterThan(0);
    expect(reversedSynergies.length).toBe(forwardSynergies.length);
  });

  it('never marks an unfavourable matchup as a favourable ban threat', () => {
    const state = quickDraft(['antimage', 'crystal_maiden', 'mars'], ['axe']);
    const bans = banRecommendations(state, 'radiant', context, 50);
    for (const ban of bans) {
      for (const reason of ban.reasons) {
        if (reason.kind === 'matchup' && reason.text.startsWith('Favourable head-to-head')) {
          expect(reason.weight).toBeGreaterThan(0);
        }
      }
    }
  });

  it('does not penalize 4th-pick candidates with a false unassigned-positions warning', () => {
    const state = quickDraft(['antimage', 'storm_spirit', 'mars'], ['medusa', 'puck', 'axe']);
    const picks = recommendPicks(state, 'radiant', context, { position: 4, limit: 20 });
    expect(picks.length).toBeGreaterThan(0);
    for (const pick of picks) {
      expect(pick.reasons.some((r) => r.text.includes('Unassigned positions'))).toBe(false);
    }
  });

  it('evaluates candidates in their best open position when position is null (Any)', () => {
    const state = quickDraft([], ['storm_spirit']);
    const picks = recommendPicks(state, 'radiant', context, { position: null, limit: HEROES.length });
    const silencer = picks.find((pick) => pick.hero.slug === 'silencer');
    expect(silencer).toBeDefined();
    expect([4, 5]).toContain(silencer!.primaryPosition);
    expect(silencer!.reasons.find((r) => r.kind === 'role')?.weight).toBeGreaterThan(5);
  });

  it('keeps off-role reason weights negative even for tertiary flex positions', () => {
    // Magnus is primary P3 with P4 secondary and P2 tertiary (weight 0.3, Off-role for Mid).
    const state = quickDraft([], []);
    const picks = recommendPicks(state, 'radiant', context, { position: 2, limit: HEROES.length });
    const mag = picks.find((pick) => pick.hero.slug === 'magnataur');
    expect(mag).toBeDefined();
    const roleReason = mag!.reasons.find((r) => r.kind === 'role');
    expect(roleReason?.text).toMatch(/Off-role Mid/i);
    expect(roleReason!.weight).toBeLessThan(0);
  });

  it('penalizes anti-synergy severity escalation from a third greedy candidate', () => {
    const greedy = HEROES.filter((candidate) => heroProfile(candidate).vulnerabilities.includes('greedyTiming'));
    expect(greedy.length).toBeGreaterThanOrEqual(3);
    let state = createDraftState('quick', 'radiant');
    state = add(state, 'radiant', greedy[0].slug, 0);
    state = add(state, 'radiant', greedy[1].slug, 1);
    const picks = recommendPicks(state, 'radiant', context, { limit: HEROES.length });
    const third = picks.find((pick) => pick.hero.slug === greedy[2].slug);
    expect(third).toBeDefined();
    const escalation = third!.reasons.find(
      (reason) => reason.kind === 'antiSynergy' && /Greedy timing overlap/.test(reason.text),
    );
    expect(escalation).toBeDefined();
    expect(escalation!.weight).toBeLessThan(0);
  });

  it('only cites lane tools owned by the outlook side', () => {
    let state = createDraftState('quick', 'radiant');
    state = expectOkState(
      executeCommand(state, { type: 'pick', side: 'radiant', heroId: hero('antimage').id, position: 1 }),
    );
    state = expectOkState(
      executeCommand(state, { type: 'pick', side: 'dire', heroId: hero('crystal_maiden').id, position: 3 }),
    );
    for (const lane of teamAnalysis(state, 'radiant').lanes) {
      const ownAbilities = new Set(
        lane.own.flatMap((teamHero) => heroProfile(teamHero).traits.flatMap((trait) => (trait.ability ? [trait.ability] : []))),
      );
      for (const note of lane.notes) {
        const match = /Lane tools include (.+)\.$/.exec(note);
        if (match) expect(ownAbilities.has(match[1])).toBe(true);
      }
    }
  });

  it('has no unnamed trait shadowing a named trait for the same key', () => {
    for (const candidate of HEROES) {
      const byKey = new Map<string, { ability?: string; strength: number }[]>();
      for (const trait of heroProfile(candidate).traits) {
        byKey.set(trait.key, [...(byKey.get(trait.key) ?? []), trait]);
      }
      for (const [key, traits] of byKey) {
        const top = [...traits].sort((a, b) => b.strength - a.strength)[0];
        if (top && !top.ability) {
          expect(
            traits.some((trait) => trait.ability),
            `${candidate.slug} ${key}: unnamed top trait shadows a named weaker trait`,
          ).toBe(false);
        }
      }
    }
  });

  it('does not hand a phantom Draft Advantage to an empty 0-hero team after one pick', () => {
    const onePick = quickDraft(['abaddon'], []);
    const advAbaddon = draftAdvantage(onePick, context);
    expect(advAbaddon.radiant).toBeGreaterThanOrEqual(45);
    expect(advAbaddon.leader).not.toBe('dire');

    const lowCoverage = draftAdvantage(quickDraft(['phantom_assassin'], []), context);
    expect(lowCoverage.radiant).toBeGreaterThanOrEqual(50);
    expect(lowCoverage.leader).not.toBe('dire');

    const oneUtilityPick = quickDraft(['mars'], []);
    const advMars = draftAdvantage(oneUtilityPick, context);
    expect(advMars.radiant).toBeGreaterThanOrEqual(48);
    expect(advMars.leader).not.toBe('dire');

    // When real enemies are present, a disadvantaged 4-hero lineup must not get
    // pinned to 50 and then drop below 50 when a helpful 5th hero is added.
    const fourVsFive = quickDraft(
      ['phantom_assassin', 'sniper', 'drow_ranger', 'medusa'],
      ['axe', 'earthshaker', 'mars', 'oracle', 'centaur'],
    );
    const fiveVsFive = quickDraft(
      ['phantom_assassin', 'sniper', 'drow_ranger', 'medusa', 'magnataur'],
      ['axe', 'earthshaker', 'mars', 'oracle', 'centaur'],
    );
    const adv4 = draftAdvantage(fourVsFive, context);
    const adv5 = draftAdvantage(fiveVsFive, context);
    expect(adv4.radiant).toBeLessThan(50);
    expect(adv5.radiant).toBeGreaterThanOrEqual(adv4.radiant);
  });

  it('cites the same ability in composition reason text as in its structured ability field', () => {
    const picks = recommendPicks(createDraftState('quick', 'radiant'), 'radiant', context, { limit: HEROES.length });
    let checked = 0;
    for (const pick of picks) {
      for (const reason of pick.reasons) {
        if (reason.kind === 'composition' && reason.ability) {
          expect(reason.text).toContain(reason.ability);
          checked += 1;
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('carries structured combo membership into team analysis synergies', () => {
    const state = quickDraft(['enigma', 'disruptor', 'leshrac'], []);
    const analysis = teamAnalysis(state, 'radiant');
    const comboEntry = analysis.synergies.find((entry) => entry.evidence.some((item) => item.comboHeroes));
    expect(comboEntry).toBeDefined();
    const comboIds = new Set(comboEntry!.evidence[0].comboHeroes!.map((comboHero) => comboHero.id));
    expect(comboEntry!.heroes.map((comboHero) => comboHero.id).sort((a, b) => a - b)).toEqual(
      [...comboIds].sort((a, b) => a - b),
    );
  });

  it('evaluates candidates in their primary role when lineup is already full and position is null', () => {
    const full = quickDraft(
      ['antimage', 'storm_spirit', 'mars', 'dark_willow', 'crystal_maiden'],
      ['medusa'],
    );
    const picks = recommendPicks(full, 'radiant', context, { position: null, limit: HEROES.length });
    const oracle = picks.find((pick) => pick.hero.slug === 'oracle');
    expect(oracle).toBeDefined();
    expect(oracle!.primaryPosition).toBe(5);
  });
});

describe('replace-aware ranking and input hardening', () => {
  it('does not count the replaced occupant as an ally', () => {
    // Magnus+Sven is a curated combo; replacing Sven must not credit a
    // candidate with completing a combo involving the hero being removed,
    // nor flag duplicate-position anti-synergy against the occupant.
    const state = quickDraft(['magnataur', 'sven'], ['medusa']);
    const occupant = hero('sven');
    const { picks: ranked } = rankCandidates(state, 'radiant', context, {
      position: 1,
      replaceHeroId: occupant.id,
      limit: HEROES.length,
    });
    for (const pick of ranked) {
      for (const reason of pick.reasons) {
        expect(reason.text).not.toContain('Sven');
      }
    }
    expect(ranked.some((pick) => pick.hero.id === occupant.id)).toBe(false);
  });

  it('credits ban candidates that complete an enemy combo', () => {
    const state = quickDraft([], ['magnataur', 'sven']);
    const bans = banRecommendations(state, 'radiant', context, HEROES.length);
    const withCombo = bans.filter((ban) =>
      ban.reasons.some((reason) => reason.text.startsWith('Completes their combo')),
    );
    expect(withCombo.length).toBeGreaterThan(0);
  });

  it('returns no rows for negative or NaN limits', () => {
    const state = quickDraft(['antimage'], ['medusa']);
    expect(rankCandidates(state, 'radiant', context, { limit: -1 }).picks).toEqual([]);
    expect(rankCandidates(state, 'radiant', context, { limit: Number.NaN }).picks).toEqual([]);
    expect(rankCandidates(state, 'radiant', context, { limit: Number.NEGATIVE_INFINITY }).picks).toEqual([]);
    expect(banRecommendations(state, 'radiant', context, -5)).toEqual([]);
    expect(banRecommendations(state, 'radiant', context, Number.NEGATIVE_INFINITY)).toEqual([]);
  });

  it('treats a +Infinity limit as unbounded', () => {
    const state = quickDraft(['antimage'], ['medusa']);
    const ranked = rankCandidates(state, 'radiant', context, {
      limit: Number.POSITIVE_INFINITY,
      worstLimit: Number.POSITIVE_INFINITY,
    });
    // Every available hero is evaluated and returned (2 heroes are picked).
    expect(ranked.picks).toHaveLength(HEROES.length - 2);
    expect(ranked.worst).toHaveLength(HEROES.length - 2);
    expect(banRecommendations(state, 'radiant', context, Number.POSITIVE_INFINITY)).toHaveLength(
      HEROES.length - 2,
    );
  });

  it('hardens downgradeConfidence against fractional/NaN steps', () => {
    expect(downgradeConfidence('strong', Number.NaN)).toBe('strong');
    expect(downgradeConfidence('strong', 1.9)).toBe('moderate');
    expect(downgradeConfidence('strong', -3)).toBe('strong');
    expect(downgradeConfidence('strong', Number.NEGATIVE_INFINITY)).toBe('strong');
    expect(downgradeConfidence('strong', Number.POSITIVE_INFINITY)).toBe('insufficient');
    expect(downgradeConfidence('limited', Number.POSITIVE_INFINITY)).toBe('insufficient');
  });

  it('aggregates evidence over the full set, not the display-truncated list', () => {
    // Silencer vs five spell-reliant enemies produces 5 curated mechanical
    // notes plus 4 statistical samples >=30 games (Storm 76, Ember 84,
    // Puck 73, Invoker 86; Tinker's 14-game sample is below the evidence
    // threshold). That is 9 evidence items, so the top-8 display slice
    // drops the smallest statistical sample — the aggregates must not.
    const state = quickDraft([], ['storm_spirit', 'ember_spirit', 'puck', 'tinker', 'invoker']);
    const picks = recommendPicks(state, 'radiant', context, { position: 4, limit: HEROES.length });
    const silencer = picks.find((pick) => pick.hero.slug === 'silencer');
    expect(silencer).toBeDefined();
    expect(silencer!.sampleGames).toBe(76 + 84 + 73 + 86);
    expect(silencer!.evidenceSummary).toContain('4 matchup samples ≥30 games');
    expect(silencer!.evidenceSummary).toContain('5 mechanical notes');
    // Display evidence stays truncated.
    expect(silencer!.counters.length).toBeLessThanOrEqual(4);
    const enemies = ['storm_spirit', 'ember_spirit', 'puck', 'tinker', 'invoker'].map(hero);
    expect(countersAgainst(hero('silencer'), enemies)).toHaveLength(8);
  });

  it('surfaces negative ban matchup points as a reason that accounts for the score', () => {
    // Windranger's head-to-head into Treant Protector is strongly
    // unfavourable (34/108), so banning her scores below the 50 baseline;
    // that deduction must be visible, not silently absorbed.
    const state = quickDraft(['treant'], []);
    const bans = banRecommendations(state, 'radiant', context, HEROES.length);
    const windranger = bans.find((ban) => ban.hero.slug === 'windrunner');
    expect(windranger).toBeDefined();
    const unfavourable = windranger!.reasons.find((reason) =>
      reason.text.startsWith('Unfavourable head-to-head into Treant Protector'),
    );
    expect(unfavourable).toBeDefined();
    expect(unfavourable!.weight).toBeLessThan(0);
    // An unfavourable head-to-head is not a threat to our lineup.
    expect(windranger!.threatTo.map((threat) => threat.slug)).not.toContain('treant');
    // All reasons fit in the top-5 display here, so their weights must
    // account for the score's distance from the 50 baseline (rounding only).
    expect(windranger!.reasons.length).toBeLessThanOrEqual(5);
    const weightSum = windranger!.reasons.reduce((sum, reason) => sum + reason.weight, 0);
    expect(Math.abs(weightSum - (windranger!.score - 50))).toBeLessThanOrEqual(0.51);
  });

  it('displayed reason weights account for the score across varied drafts', () => {
    const drafts: Array<[string[], string[]]> = [
      [['antimage', 'crystal_maiden'], ['medusa', 'storm_spirit']],
      [['lion', 'shadow_shaman', 'sven'], ['phantom_assassin', 'puck']],
      [['treant', 'windrunner'], ['axe', 'lich', 'sniper']],
      [[], ['invoker', 'tinker']],
    ];
    for (const [radiant, dire] of drafts) {
      const state = quickDraft(radiant, dire);
      for (const pick of recommendPicks(state, 'radiant', context, { limit: 25 })) {
        const weightSum = pick.reasons.reduce((sum, reason) => sum + reason.weight, 0);
        // Rounding to an integer score (and the blind-phase clamp when no
        // enemies are picked) are the only allowed gaps.
        const tolerance = dire.length === 0 ? 20 : 0.51;
        expect(
          Math.abs(weightSum - (pick.score - 50)),
          `${pick.hero.slug} score ${pick.score} vs weights ${weightSum}`,
        ).toBeLessThanOrEqual(tolerance);
      }
      for (const ban of banRecommendations(state, 'radiant', context, 25)) {
        const weightSum = ban.reasons.reduce((sum, reason) => sum + reason.weight, 0);
        expect(
          Math.abs(weightSum - (ban.score - 50)),
          `ban ${ban.hero.slug} score ${ban.score} vs weights ${weightSum}`,
        ).toBeLessThanOrEqual(0.51);
      }
    }
  });

  it('credits curated combos in Draft Advantage', () => {
    const dire = ['antimage', 'medusa', 'storm_spirit', 'puck', 'tinker'];
    const withCombo = draftAdvantage(
      quickDraft(['enigma', 'disruptor', 'leshrac', 'lion', 'sven'], dire),
      context,
    );
    const withoutCombo = draftAdvantage(
      quickDraft(['enigma', 'crystal_maiden', 'leshrac', 'lion', 'sven'], dire),
      context,
    );
    expect(withCombo.complete).toBe(true);
    expect(withCombo.radiant).toBeGreaterThan(withoutCombo.radiant);
  });

  it('does not label empty or partial teams with Weak identities', () => {
    const empty = compositionFor([], 'radiant');
    expect(empty.identities.some((identity) => identity.startsWith('Weak'))).toBe(false);
    const partial = compositionFor([hero('antimage')], 'radiant');
    expect(partial.identities.some((identity) => identity.startsWith('Weak'))).toBe(false);
  });
});
