import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { DATASET, heroProfile } from '../data';
import {
  banRecommendations,
  draftAdvantage,
  rankCandidates,
  teamAnalysis,
  type AnalysisContext,
} from '../domain/analysis';
import { currentCmAction, getTeamPicks, rapMaxPerTeam, type DraftState } from '../domain/draft';
import { POSITION_LABELS } from '../domain/rules';
import type {
  BanRecommendation,
  CounterEvidence,
  Hero,
  HeroRecommendation,
  Position,
  RecommendationReason,
  Side,
} from '../domain/types';
import {
  AbilityChips,
  CategoryBadge,
  ConfidenceBadge,
  DraftFitRing,
  EmptyState,
  EvidenceBadge,
  InlineNote,
  SideBadge,
} from './Bits';
import { Icon, type IconName } from './Icon';
import { assetHref } from '../lib/router';

type Tab = 'picks' | 'counters' | 'synergy' | 'composition' | 'bans';

const TABS: Array<{ id: Tab; label: string; icon: IconName }> = [
  { id: 'picks', label: 'Picks', icon: 'spark' },
  { id: 'counters', label: 'Counters', icon: 'sword' },
  { id: 'synergy', label: 'Synergy', icon: 'users' },
  { id: 'composition', label: 'Composition', icon: 'chart' },
  { id: 'bans', label: 'Bans', icon: 'ban' },
];

const REASON_ICON: Record<RecommendationReason['kind'], IconName> = {
  matchup: 'sword',
  mechanical: 'bolt',
  synergy: 'users',
  antiSynergy: 'alert',
  role: 'target',
  lane: 'crosshair',
  composition: 'layers',
  meta: 'chart',
  data: 'info',
};

const REASON_LABEL: Record<RecommendationReason['kind'], string> = {
  matchup: 'Matchup',
  mechanical: 'Mechanic',
  synergy: 'Synergy',
  antiSynergy: 'Friction',
  role: 'Role',
  lane: 'Lane',
  composition: 'Composition',
  meta: 'Meta',
  data: 'Data note',
};

function otherSide(side: Side): Side {
  return side === 'radiant' ? 'dire' : 'radiant';
}

/**
 * After a pick/ban action the acted-on card unmounts; if the button that had
 * focus is gone, land on the panel heading instead of dropping to <body>.
 * A rejected action keeps its card (and button) mounted, so focus stays put.
 */
function focusPanelAfterRemoval(button: HTMLElement) {
  window.requestAnimationFrame(() => {
    if (!button.isConnected) {
      const title = document.getElementById('analysis-title');
      // On the single-column layout a pick switches to the board column, so
      // this heading is display:none and focusing it is a no-op (focus would
      // drop to <body>). Fall back to the board heading, which is visible.
      if (title && title.getClientRects().length > 0) {
        title.focus({ preventScroll: true });
      } else {
        document.getElementById('board-title')?.focus({ preventScroll: true });
      }
    }
  });
}

export function AnalysisPanel({
  state,
  side,
  onSideChange,
  context,
  position,
  onPositionChange,
  onPick,
  onBan,
  onOpenData,
  banEntry = false,
  replaceHeroId = null,
}: {
  state: DraftState;
  side: Side;
  onSideChange: (side: Side) => void;
  context: AnalysisContext;
  position: Position | 0;
  onPositionChange: (position: Position | 0) => void;
  onPick: (hero: Hero, side?: Side) => void;
  onBan: (hero: Hero) => void;
  onOpenData: (event?: { currentTarget: HTMLElement }) => void;
  /** Ranked All Pick "record known bans" mode: the card action records a ban. */
  banEntry?: boolean;
  /**
   * Quick Draft target-slot occupant on the analysis side. Adding a candidate
   * replaces this hero regardless of the position filter; scoring only treats
   * it as a replacement when the filter matches the occupant's position.
   */
  replaceHeroId?: number | null;
}) {
  const [tab, setTab] = useState<Tab>('picks');
  const panelRef = useRef<HTMLElement>(null);
  const manualTabRef = useRef(false);
  const prevModeRef = useRef(state.mode);
  const selectTab = (next: Tab) => {
    manualTabRef.current = true;
    setTab(next);
  };
  const [limit, setLimit] = useState(6);
  const analysis = useMemo(() => teamAnalysis(state, side), [state, side]);
  const enemyAnalysis = useMemo(() => teamAnalysis(state, otherSide(side)), [state, side]);
  const advantage = useMemo(() => draftAdvantage(state, context), [state, context]);
  const advantageTotal = Math.max(1, advantage.radiant + advantage.dire);
  const action = currentCmAction(state);

  useEffect(() => {
    setLimit(6);
    // A tab the user picked manually survives one turn change (consumed on
    // use); mode changes always re-derive the sensible default tab.
    const modeChanged = prevModeRef.current !== state.mode;
    prevModeRef.current = state.mode;
    if (manualTabRef.current && !modeChanged) {
      manualTabRef.current = false;
      return;
    }
    manualTabRef.current = false;
    // Never yank the tab out from under a user who is interacting inside the
    // panel (their focused card/tab would unmount and focus would be lost).
    if (panelRef.current?.contains(document.activeElement)) return;
    if (state.mode === 'captains') {
      const current = currentCmAction(state);
      setTab(current?.kind === 'ban' ? 'bans' : 'picks');
    } else {
      setTab('picks');
    }
    // Only react to a new turn or a mode change, not every hero edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.mode, state.cmTurn, state.firstPick]);

  // One pool evaluation feeds both the best and the weakest reads.
  // Quick Draft: the scoring occupant is the target-slot hero ONLY when the
  // position filter matches that hero's position; any other filter is an
  // addition read (the occupant stays an ally in the evaluation), even though
  // the Add action itself still replaces the target occupant.
  // Other modes keep the occupied-position replacement read.
  const replacePick =
    replaceHeroId !== null
      ? getTeamPicks(state, side).find((pick) => pick.heroId === replaceHeroId)
      : undefined;
  const occupantId =
    state.mode === 'quick'
      ? replacePick && position === replacePick.position
        ? replaceHeroId
        : null
      : position
        ? getTeamPicks(state, side).find((pick) => pick.position === position)?.heroId ?? null
        : null;
  const ranked = useMemo(
    () =>
      tab === 'picks'
        ? rankCandidates(state, side, context, {
            position: position || null,
            limit: 30,
            worstLimit: 5,
            replaceHeroId: occupantId,
          })
        : { picks: [], worst: [] },
    [state, side, context, position, tab, occupantId],
  );
  const picks = ranked.picks;
  const worst = ranked.worst;
  const bans = useMemo(
    () => (tab === 'bans' ? banRecommendations(state, side, context, 8) : []),
    [state, side, context, tab],
  );

  const teamFull = analysis.composition.heroes.length >= 5;
  const pickWindow = state.mode === 'captains' ? action?.kind === 'pick' && action.side === side : true;
  const rapPhaseFull =
    state.mode === 'allpick' && getTeamPicks(state, side).length >= rapMaxPerTeam(state.allPick.phase);
  const canPick = banEntry
    ? state.allPick.bans.length < 16
    : state.mode === 'captains'
      ? Boolean(pickWindow)
      : state.mode === 'quick'
        ? !teamFull || replaceHeroId !== null
        : !teamFull && !rapPhaseFull && state.allPick.userSide === side;
  const canBan = state.mode === 'captains' && action?.kind === 'ban' && action.side === side;

  const sidePicks = getTeamPicks(state, side);
  const totalBoardPicks = sidePicks.length + getTeamPicks(state, otherSide(side)).length;

  return (
    <section className="analysis" aria-label="Draft analysis" ref={panelRef}>
      <header className="analysis__head">
        <div>
          <span className="eyebrow">Draft intelligence</span>
          <h2 id="analysis-title" tabIndex={-1}>
            Analysis
          </h2>
        </div>
        <div className="side-switch" role="group" aria-label="Analysis perspective">
          <button
            type="button"
            className={side === 'radiant' ? 'is-active is-radiant' : ''}
            onClick={() => onSideChange('radiant')}
            aria-pressed={side === 'radiant'}
          >
            Radiant
          </button>
          <button
            type="button"
            className={side === 'dire' ? 'is-active is-dire' : ''}
            onClick={() => onSideChange('dire')}
            aria-pressed={side === 'dire'}
          >
            Dire
          </button>
        </div>
      </header>

      <div className="analysis__meta">
        <span><SideBadge side={side} short /></span>
        <span>{sidePicks.length}/5 placed</span>
        <span>{context.rank === 'all' ? 'All ranks' : 'Bracket filter'}</span>
        <button type="button" onClick={onOpenData}>Data &amp; limits</button>
      </div>

      <div className="advantage-mini">
        <div className="advantage-mini__head">
          <span>Draft Advantage</span>
          <span>{advantage.complete ? 'Full draft' : 'Partial'}</span>
        </div>
        <div className="advantage-mini__bar" role="img" aria-label={`Radiant ${advantage.radiant}, Dire ${advantage.dire}`}>
          <i style={{ width: `${(advantage.radiant / advantageTotal) * 100}%` }} />
          <b style={{ width: `${(advantage.dire / advantageTotal) * 100}%` }} />
        </div>
        <div className="advantage-mini__labels">
          <span>R {advantage.radiant}</span>
          <span>D {advantage.dire}</span>
        </div>
        <p>{advantage.label}. Index, not win probability.</p>
      </div>

      <div
        className="analysis-tabs"
        role="tablist"
        aria-label="Analysis sections"
        onKeyDown={(event) => {
          const index = TABS.findIndex((item) => item.id === tab);
          if (index < 0) return;
          let nextIndex = -1;
          if (event.key === 'ArrowRight') nextIndex = (index + 1) % TABS.length;
          else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + TABS.length) % TABS.length;
          else if (event.key === 'Home') nextIndex = 0;
          else if (event.key === 'End') nextIndex = TABS.length - 1;
          if (nextIndex >= 0) {
            event.preventDefault();
            const nextTab = TABS[nextIndex].id;
            selectTab(nextTab);
            document.getElementById(`analysis-tab-${nextTab}`)?.focus();
          }
        }}
      >
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            id={`analysis-tab-${item.id}`}
            role="tab"
            aria-selected={tab === item.id}
            aria-controls="analysis-body"
            tabIndex={tab === item.id ? 0 : -1}
            className={tab === item.id ? 'is-active' : ''}
            onClick={() => selectTab(item.id)}
          >
            <Icon name={item.icon} size={14} />
            {item.label}
            {item.id === 'counters' && analysis.counters.length ? <span>{analysis.counters.length}</span> : null}
          </button>
        ))}
      </div>

      <div className="analysis-body" id="analysis-body" role="tabpanel" aria-labelledby={`analysis-tab-${tab}`}>
        {state.mode === 'captains' && action?.kind === 'ban' && side === action.side ? (
          <InlineNote tone="warn" icon="ban">
            Ban window. The recommendation list below is a threat read, not a pick ranking.
          </InlineNote>
        ) : null}

        {context.rank !== 'all' ? (
          <InlineNote tone="warn" icon="info">
            Bracket filter is set, but the shipped sample is all-ranks. Matchup confidence is lowered;
            no bracket-specific win rate is being shown.
          </InlineNote>
        ) : null}

        {tab === 'picks' ? (
          <>
            <div className="picks-toolbar">
              <div>
                <span className="toolbar-label">Recommend for</span>
                <strong>{side === 'radiant' ? 'Radiant' : 'Dire'}</strong>
              </div>
              <div className="position-pills" role="group" aria-label="Target position">
                <button
                  type="button"
                  className={position === 0 ? 'is-active' : ''}
                  onClick={() => onPositionChange(0)}
                  aria-pressed={position === 0}
                >
                  Any
                </button>
                {([1, 2, 3, 4, 5] as Position[]).map((pos) => (
                  <button
                    key={pos}
                    type="button"
                    className={position === pos ? 'is-active' : ''}
                    onClick={() => onPositionChange(pos)}
                    aria-pressed={position === pos}
                    aria-label={`P${pos} ${POSITION_LABELS[pos]}`}
                    title={POSITION_LABELS[pos]}
                  >
                    P{pos}
                  </button>
                ))}
              </div>
            </div>
            <p className="analysis-disclaimer">
              Ranked by <strong>Draft Fit</strong> — matchup, mechanics, synergy, role, lane and
              composition. Not a win probability. Open any card to see its evidence and spell icons.
            </p>
            {totalBoardPicks === 0 ? (
              <InlineNote tone="neutral" icon="crosshair">
                Pick heroes on the board — or filter a role (P1–P5) above — to unlock live counters, allied combos, and lane reads.
              </InlineNote>
            ) : null}

            {picks.length === 0 ? (
              <EmptyState
                title="No legal heroes left"
                body="Every hero in this pool is already picked or banned. Undo an action to reopen the pool."
              />
            ) : (
              <div className="rec-list">
                {picks.slice(0, limit).map((pick, index) => (
                  <RecommendationCard
                    key={pick.hero.id}
                    rank={index + 1}
                    recommendation={pick}
                    canAct={canPick}
                    actionLabel={
                      banEntry
                        ? 'Record ban'
                        : state.mode === 'captains'
                          ? `Pick for ${side}`
                          : state.mode === 'quick' && replaceHeroId !== null
                            ? side === 'radiant'
                              ? 'Replace on Radiant'
                              : 'Replace on Dire'
                            : side === 'radiant'
                              ? 'Add to Radiant'
                              : 'Add to Dire'
                    }
                    onAction={() => (banEntry ? onPick(pick.hero) : onPick(pick.hero, side))}
                    disabledReason={
                      banEntry
                        ? state.allPick.bans.length >= 16
                          ? 'Ban list full — clear a recorded ban.'
                          : undefined
                        : teamFull && !(state.mode === 'quick' && replaceHeroId !== null)
                          ? 'Lineup full — adjust a slot on the board.'
                          : state.mode === 'captains'
                            ? action
                              ? 'Pick window closed — wait for this side’s pick turn.'
                              : 'Draft complete — reset or undo to keep drafting.'
                            : state.mode === 'allpick'
                              ? rapPhaseFull
                                ? `Phase ${state.allPick.phase} cap reached — advance the phase after the round is revealed.`
                                : 'Your side only — switch hero pool target to record enemy picks.'
                              : undefined
                    }
                  />
                ))}
              </div>
            )}

            {picks.length > limit ? (
              <button
                type="button"
                className="btn btn--secondary btn--block"
                onClick={() => {
                  // The final expansion unmounts this button; rescue focus to
                  // the panel heading instead of dropping it to <body>.
                  const willUnmount = picks.length <= limit + 6;
                  setLimit((value) => Math.min(30, value + 6));
                  if (willUnmount) {
                    window.requestAnimationFrame(() => {
                      // Only rescue if focus actually dropped; a fast Tab
                      // or click in between must not be overridden.
                      if (document.activeElement === document.body) {
                        document.getElementById('analysis-title')?.focus({ preventScroll: true });
                      }
                    });
                  }
                }}
              >
                Show more recommendations
                <Icon name="chevronDown" size={15} />
              </button>
            ) : null}

            {worst.length ? (
              <details className="worst-picks">
                <summary>
                  <span>
                    <Icon name="alert" size={15} />
                    Contextual weak fits
                  </span>
                  <span>{worst.length} reads</span>
                  <Icon name="chevronDown" size={15} />
                </summary>
                <p>
                  These heroes are not universally weak. Each is a relatively weak fit for <em>this</em> draft
                  state; the strongest concern is shown, or a no-signal note when none dominates.
                </p>
                <div className="worst-list">
                  {worst.map((pick) => {
                    const concern =
                      pick.reasons
                        .filter((reason) => reason.weight < 0)
                        .sort((a, b) => a.weight - b.weight)[0]?.text ??
                      'Lower contextual fit than the alternatives; no single negative signal dominates.';
                    return (
                      <div key={pick.hero.id} className="worst-row">
                        <img src={assetHref(pick.hero.icon)} alt="" width="32" height="32" />
                        <div>
                          <strong>{pick.hero.name}</strong>
                          <span className="worst-row__reason">{concern}</span>
                          <ConfidenceBadge confidence={pick.confidence} />
                        </div>
                        <DraftFitRing score={pick.score} size={40} label="Fit" />
                      </div>
                    );
                  })}
                </div>
              </details>
            ) : null}
          </>
        ) : null}

        {tab === 'counters' ? (
          <div className="counter-view">
            <div className="view-intro">
              <h3>Who answers whom</h3>
              <p>
                Statistical samples and curated mechanics are kept separate. A small sample is shown
                with its own confidence — never promoted into a definitive counter.
              </p>
            </div>
            <h4 className="subhead">Your answers</h4>
            {analysis.counters.every((entry) => entry.evidence.length === 0) ? (
              <EmptyState
                icon="sword"
                title="No counter evidence yet"
                body="Add both sides or load a fuller draft. Mechanical and matchup reads appear once there is a hero to answer."
              />
            ) : (
              <div className="counter-groups">
                {analysis.counters.map(({ hero, evidence }) => (
                  <CounterGroup key={hero.id} hero={hero} evidence={evidence} />
                ))}
              </div>
            )}
            <h4 className="subhead">Their answers into you</h4>
            {enemyAnalysis.counters.some((entry) => entry.evidence.length) ? (
              <div className="counter-groups">
                {enemyAnalysis.counters.map(({ hero, evidence }) => (
                  <CounterGroup key={hero.id} hero={hero} evidence={evidence} compact />
                ))}
              </div>
            ) : (
              <p className="muted-block">No enemy-lineup counter reads yet.</p>
            )}
          </div>
        ) : null}

        {tab === 'synergy' ? (
          <div className="synergy-view">
            <div className="view-intro">
              <h3>Combinations, not correlations</h3>
              <p>
                No allied-pair win rates are available from the shipped source. These links are curated
                ability combinations or modelled composition overlap, and each is labelled accordingly.
              </p>
            </div>
            {analysis.synergies.length === 0 ? (
              <EmptyState
                icon="users"
                title="No allied links yet"
                body="Add two or more heroes to this side. Pair and multi-hero combinations will appear with execution notes and risks."
              />
            ) : (
              <div className="synergy-list">
                {analysis.synergies.slice(0, 8).map((entry, index) => (
                  <div key={`${entry.heroes.map((hero) => hero.id).join('-')}-${index}`} className="synergy-card">
                    <div className="synergy-card__heroes">
                      {entry.heroes.map((hero) => (
                        <span key={hero.id} className="mini-hero">
                          <img src={assetHref(hero.icon)} alt="" width="32" height="32" />
                          {hero.name}
                        </span>
                      ))}
                      <span className="synergy-card__plus">+</span>
                    </div>
                    {entry.evidence.map((evidence, evidenceIndex) => (
                      <div key={`${evidence.label}-${evidenceIndex}`} className="synergy-evidence">
                        <div className="synergy-evidence__head">
                          <strong>{evidence.label}</strong>
                          <EvidenceBadge evidence={evidence.kind === 'curated' ? 'curated' : 'modelled'} />
                        </div>
                        {evidence.ability ? <AbilityChips abilities={evidence.ability} heroSlugs={evidence.abilityHeroSlugs} /> : null}
                        <p>{evidence.detail}</p>
                        {evidence.execution ? (
                          <p className="fine-print"><b>Execution:</b> {evidence.execution}</p>
                        ) : null}
                        {evidence.risk ? (
                          <p className="fine-print"><b>Risk:</b> {evidence.risk}</p>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}

            <h4 className="subhead">Friction and overlap</h4>
            {analysis.composition.antiSynergy.length ? (
              <div className="friction-list">
                {analysis.composition.antiSynergy.map((finding) => (
                  <div key={finding.label} className={`friction friction--${finding.severity}`}>
                    <div className="friction__head">
                      <Icon name="alert" size={15} />
                      <strong>{finding.label}</strong>
                      <span>{finding.severity} risk</span>
                    </div>
                    <p>{finding.detail}</p>
                    <p className="fine-print"><b>Compensate:</b> {finding.compensation}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted-block">No structural friction is flagged for this partial lineup.</p>
            )}
          </div>
        ) : null}

        {tab === 'composition' ? (
          <CompositionView
            side={side}
            context={context}
            analysis={analysis}
            enemyAnalysis={enemyAnalysis}
          />
        ) : null}

        {tab === 'bans' ? (
          <div className="bans-view">
            <div className="view-intro">
              <h3>Threats to remove</h3>
              <p>
                Contextual bans for <strong>{side === 'radiant' ? 'Radiant' : 'Dire'}</strong>: heroes
                that answer your current lineup or fit what the opponent is building. This is not a
                global ban tier list.
              </p>
            </div>
            {bans.length === 0 ? (
              <EmptyState title="No threats available" body="Every hero is already unavailable, or the pool is empty." />
            ) : (
              <div className="ban-rec-list">
                {bans.map((ban) => (
                  <BanCard
                    key={ban.hero.id}
                    ban={ban}
                    canAct={canBan}
                    onAction={() => onBan(ban.hero)}
                  />
                ))}
              </div>
            )}
          </div>
        ) : null}
      </div>
    </section>
  );
}

function RecommendationCard({
  rank,
  recommendation,
  canAct,
  actionLabel,
  disabledReason,
  onAction,
}: {
  rank: number;
  recommendation: HeroRecommendation;
  canAct: boolean;
  actionLabel: string;
  disabledReason?: string;
  onAction: () => void;
}) {
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const hero = recommendation.hero;
  const profile = heroProfile(hero);
  const primaryReasons = recommendation.reasons.filter((reason) => reason.weight > 0).slice(0, 3);
  return (
    <article className="rec-card">
      <div className="rec-card__top">
        <span className="rec-rank">{String(rank).padStart(2, '0')}</span>
        <div className="rec-hero">
          <img src={assetHref(hero.portrait)} alt="" width="256" height="144" loading="lazy" decoding="async" />
          <div>
            <div className="rec-name">
              <strong>{hero.name}</strong>
              <CategoryBadge category={recommendation.category} />
            </div>
            <span className="rec-sub">
              {profile.damage} damage · {hero.attack} · P{recommendation.primaryPosition}{' '}
              {POSITION_LABELS[recommendation.primaryPosition]}
            </span>
          </div>
        </div>
        <DraftFitRing score={recommendation.score} />
      </div>

      <div className="rec-badges">
        <ConfidenceBadge confidence={recommendation.confidence} compact />
        <span className="rec-badge">
          <Icon name="target" size={12} />
          {recommendation.suggestedPositions.map((pos) => `P${pos}`).join(' / ')}
        </span>
        {recommendation.sampleGames > 0 ? (
          <span className="rec-badge" title="Total games behind the matchup samples shown">
            <Icon name="chart" size={12} />
            {recommendation.sampleGames.toLocaleString()} games
          </span>
        ) : (
          <span className="rec-badge rec-badge--thin">No sample</span>
        )}
      </div>

      <p className="rec-main">{recommendation.mainReason}</p>

      {primaryReasons.length ? (
        <div className="reason-tags">
          {primaryReasons.map((reason, index) => (
            <span key={`${reason.kind}-${index}`} className={`reason-tag reason-tag--${reason.kind}`}>
              <Icon name={REASON_ICON[reason.kind]} size={12} />
              {REASON_LABEL[reason.kind]}
            </span>
          ))}
        </div>
      ) : null}

      <div className="rec-actions">
        <button type="button" className="rec-expand" onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-controls={detailsId}>
          {open ? 'Hide evidence' : 'Why this pick?'}
          <Icon name={open ? 'chevronUp' : 'chevronDown'} size={14} />
        </button>
        <button
          type="button"
          className="btn btn--primary btn--sm"
          onClick={(event) => {
            onAction();
            focusPanelAfterRemoval(event.currentTarget);
          }}
          disabled={!canAct}
          title={disabledReason ?? actionLabel}
          aria-label={!canAct && disabledReason ? `${actionLabel} unavailable: ${disabledReason}` : undefined}
        >
          <Icon name={canAct ? 'plus' : 'lock'} size={14} />
          {canAct ? actionLabel : disabledReason?.split(' — ')[0] ?? 'Not available'}
        </button>
      </div>

      {open ? (
        <div className="rec-details" id={detailsId}>
          <div className="rec-details__reasons">
            <h4>Reason chain</h4>
            {recommendation.reasons.map((reason, index) => {
              const weight = Math.round(reason.weight * 10) / 10 || 0;
              return (
                <div key={`${reason.kind}-${index}`} className="reason-row">
                  <span className={`reason-row__icon reason-row__icon--${reason.kind}`}>
                    <Icon name={REASON_ICON[reason.kind]} size={13} />
                  </span>
                  <div>
                    <span className="reason-row__kind">
                      {REASON_LABEL[reason.kind]}
                      {reason.evidence ? <EvidenceBadge evidence={reason.evidence} /> : null}
                      {reason.confidence ? <ConfidenceBadge confidence={reason.confidence} compact /> : null}
                    </span>
                    {reason.ability ? <AbilityChips abilities={reason.ability} compact heroSlugs={reason.abilityHeroSlugs} /> : null}
                    <p>{reason.text}</p>
                  </div>
                  <span className={`reason-row__weight ${weight >= 0 ? 'is-pos' : 'is-neg'}`}>
                    {weight > 0 ? '+' : ''}
                    {weight}
                  </span>
                </div>
              );
            })}
          </div>

          {recommendation.counters.length ? (
            <div className="rec-details__block">
              <h4>Matchup notes</h4>
              {recommendation.counters.map((counter, index) => (
                <CounterLine key={`${counter.label}-${index}`} evidence={counter} />
              ))}
            </div>
          ) : null}

          {recommendation.synergies.length ? (
            <div className="rec-details__block">
              <h4>Allied links</h4>
              {recommendation.synergies.map((synergy, index) => (
                <div key={`${synergy.label}-${index}`} className="synergy-line">
                  <EvidenceBadge evidence={synergy.kind === 'curated' ? 'curated' : 'modelled'} />
                  <div>
                    <strong>{synergy.label}</strong>
                    {synergy.ability ? <AbilityChips abilities={synergy.ability} compact heroSlugs={synergy.abilityHeroSlugs} /> : null}
                    <p>{synergy.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          <p className="rec-evidence-summary">
            <Icon name="info" size={13} />
            {recommendation.evidenceSummary}
            {recommendation.partial ? ' Partial draft: the read will change as more heroes are revealed.' : ''}
          </p>
        </div>
      ) : null}
    </article>
  );
}

function CounterGroup({ hero, evidence, compact = false }: { hero: Hero; evidence: CounterEvidence[]; compact?: boolean }) {
  if (evidence.length === 0) {
    return (
      <div className="counter-group counter-group--empty">
        <div className="counter-group__hero">
          <img src={assetHref(hero.icon)} alt="" width="32" height="32" />
          <strong>{hero.name}</strong>
        </div>
        <span className="muted">No reliable evidence against this lineup.</span>
      </div>
    );
  }
  return (
    <div className={`counter-group${compact ? ' counter-group--compact' : ''}`}>
      <div className="counter-group__hero">
        <img src={assetHref(hero.icon)} alt="" width="32" height="32" />
        <strong>{hero.name}</strong>
        <span>{evidence.filter((item) => item.edge > 0).length} edges</span>
      </div>
      <div className="counter-group__lines">
        {evidence.slice(0, 4).map((item, index) => (
          <CounterLine key={`${item.label}-${index}`} evidence={item} />
        ))}
      </div>
    </div>
  );
}

function CounterLine({ evidence }: { evidence: CounterEvidence }) {
  return (
    <div className="counter-line">
      <div className="counter-line__top">
        <EvidenceBadge evidence={evidence.kind === 'mechanical' ? 'curated' : 'statistical'} />
        <strong>{evidence.label}</strong>
        <ConfidenceBadge confidence={evidence.confidence} compact />
      </div>
      {evidence.ability ? <AbilityChips abilities={evidence.ability} compact heroSlugs={evidence.abilityHeroSlugs} /> : null}
      <p>{evidence.detail}</p>
      {evidence.kind === 'statistical' && evidence.games ? (
        <span className="counter-line__meta">
          {evidence.games.toLocaleString()} games · {Math.round((evidence.winRate ?? 0) * 100)}% WR (95% range{' '}
          {Math.round((evidence.low ?? 0) * 100)}–{Math.round((evidence.high ?? 0) * 100)}%)
        </span>
      ) : null}
    </div>
  );
}

function BanCard({
  ban,
  canAct,
  onAction,
}: {
  ban: BanRecommendation;
  canAct: boolean;
  onAction: () => void;
}) {
  return (
    <article className="ban-card">
      <div className="ban-card__hero">
        <img src={assetHref(ban.hero.portrait)} alt="" width="256" height="144" loading="lazy" />
        <div>
          <strong>{ban.hero.name}</strong>
          <span>{ban.threatTo.length ? `Threatens ${ban.threatTo.map((hero) => hero.name).join(', ')}` : 'Contextual threat'}</span>
        </div>
        <ConfidenceBadge confidence={ban.confidence} compact />
      </div>
      <ul className="ban-reasons">
        {ban.reasons.slice(0, 3).map((reason, index) => (
          <li key={`${reason.kind}-${index}`}>
            <Icon name={REASON_ICON[reason.kind]} size={12} />
            <div>
              {reason.ability ? <AbilityChips abilities={reason.ability} compact heroSlugs={reason.abilityHeroSlugs} /> : null}
              <span>{reason.text}</span>
            </div>
          </li>
        ))}
      </ul>
      <div className="ban-card__foot">
        <span className="ban-score">
          <span>Threat</span>
          <b>{ban.score}</b>
        </span>
        <button
          type="button"
          className="btn btn--secondary btn--sm"
          onClick={(event) => {
            onAction();
            focusPanelAfterRemoval(event.currentTarget);
          }}
          disabled={!canAct}
          aria-label={!canAct ? 'Ban unavailable: not a ban window for this side' : undefined}
        >
          <Icon name="ban" size={14} />
          {canAct ? 'Ban this hero' : 'Ban window closed'}
        </button>
      </div>
    </article>
  );
}

function CompositionView({
  side,
  context,
  analysis,
  enemyAnalysis,
}: {
  side: Side;
  context: AnalysisContext;
  analysis: ReturnType<typeof teamAnalysis>;
  enemyAnalysis: ReturnType<typeof teamAnalysis>;
}) {
  const composition = analysis.composition;
  const enemyComposition = enemyAnalysis.composition;
  const dimensions = composition.dimensions.filter((dimension) =>
    ['initiation', 'disable', 'save', 'teamfight', 'burst', 'sustained', 'catch', 'frontline', 'sustain', 'scaling', 'lane', 'waveClear', 'objective', 'damageBalance'].includes(dimension.key),
  );
  const compare = (key: string) => enemyComposition.dimensions.find((dimension) => dimension.key === key)?.value ?? 0;
  return (
    <div className="composition-view">
      <div className="view-intro">
        <h3>{side === 'radiant' ? 'Radiant' : 'Dire'} shape</h3>
        <p>
          A 0–100 relative index built from curated trait strengths, not a win rate. It is useful for
          spotting gaps and overlap; it is not a scoreboard.
        </p>
      </div>

      <div className="identity-tags">
        {composition.identities.length ? (
          composition.identities.map((identity) => <span key={identity}>{identity}</span>)
        ) : (
          <span>Incomplete lineup</span>
        )}
      </div>

      <div className="damage-mix">
        <div className="damage-mix__head">
          <span>Damage mix</span>
          <span>Editorial hero classifications</span>
        </div>
        <div className="damage-bar">
          <i className="is-physical" style={{ width: `${composition.damageMix.physical}%` }} />
          <i className="is-magical" style={{ width: `${composition.damageMix.magical}%` }} />
          <i className="is-mixed" style={{ width: `${composition.damageMix.mixed}%` }} />
        </div>
        <div className="damage-labels">
          <span><i className="dot dot--physical" />Physical {composition.damageMix.physical}%</span>
          <span><i className="dot dot--magical" />Magical {composition.damageMix.magical}%</span>
          <span><i className="dot dot--mixed" />Mixed {composition.damageMix.mixed}%</span>
        </div>
      </div>

      <div className="dimension-list">
        {dimensions.map((dimension) => (
          <div key={dimension.key} className="dimension">
            <div className="dimension__head">
              <strong>{dimension.label}</strong>
              <span>
                <b>{dimension.value}</b>
                <small>/100</small>
                <i>vs {compare(dimension.key)}</i>
              </span>
            </div>
            <div className="dimension__bar">
              <i style={{ width: `${dimension.value}%` }} />
              <b
                style={{ left: `min(calc(100% - 1px), ${compare(dimension.key)}%)` }}
                title={`Opponent: ${compare(dimension.key)}`}
              />
            </div>
            <p title={dimension.note}>
              {dimension.contributors.length ? `From ${dimension.contributors.join(', ')}` : 'No contributor yet'}
            </p>
          </div>
        ))}
      </div>

      <div className="composition-lower">
        <div className="composition-box">
          <h4>What this draft still needs</h4>
          {composition.needs.length ? (
            <ul className="need-list">
              {composition.needs.map((need) => <li key={need}>{need}</li>)}
            </ul>
          ) : (
            <p className="muted">No critical gap flagged in this partial read.</p>
          )}
        </div>
        <div className="composition-box">
          <h4>Opponent shape</h4>
          <div className="enemy-shape">
            {enemyComposition.dimensions
              .filter((dimension) => ['initiation', 'disable', 'save', 'teamfight', 'scaling'].includes(dimension.key))
              .map((dimension) => (
                <div key={dimension.key}>
                  <span>{dimension.label}</span>
                  <b>{dimension.value}</b>
                </div>
              ))}
            {enemyComposition.heroes.length === 0 ? <p className="muted">No enemy heroes revealed.</p> : null}
          </div>
        </div>
      </div>

      <div className="lane-section">
        <div className="lane-section__head">
          <h4>Lane outlook</h4>
          <span>Modelled lane exchange · 0–100</span>
        </div>
        {analysis.lanes.length ? (
          <div className="lane-grid">
            {analysis.lanes.map((lane) => (
              <div key={lane.lane} className="lane-card">
                <div className="lane-card__head">
                  <span>{lane.lane === 'safe' ? 'Safe lane' : lane.lane === 'mid' ? 'Mid lane' : 'Off lane'}</span>
                  <b>{lane.score}</b>
                </div>
                <strong>{lane.label}</strong>
                <div className="lane-heroes">
                  {lane.own.map((hero) => <img key={hero.id} src={assetHref(hero.icon)} alt={hero.name} width="32" height="32" title={hero.name} />)}
                  <span>vs</span>
                  {lane.enemy.map((hero) => <img key={hero.id} src={assetHref(hero.icon)} alt={hero.name} width="32" height="32" title={hero.name} />)}
                </div>
                <p>{lane.notes[0] ?? 'No lane sample; role and kit only.'}</p>
              </div>
            ))}
          </div>
        ) : (
          <p className="muted-block">Assign positions on both sides to project the three lanes.</p>
        )}
        {analysis.openPositions.length ? (
          <p className="fine-print">
            Open positions: {analysis.openPositions.map((pos) => `P${pos}`).join(', ')}. Lane reads improve
            when all five roles are assigned.
          </p>
        ) : null}
      </div>

      <InlineNote tone="neutral" icon="info">
        Draft Advantage compares these indices with matchup and synergy adjustments. It is explicitly not
        a probability that either team wins. Context: patch {DATASET.gamePatch}, statistics built on {DATASET.patch} and rolling, {context.rank === 'all' ? 'all ranks' : 'bracket filter selected'}.
      </InlineNote>
    </div>
  );
}
