import { SITE } from '../config/site';
import { DATASET } from '../data/dataset';
import type { DraftMode } from '../domain/types';
import { BrandLockup } from './BrandMark';
import { HeroScene } from './HeroScene';
import { Icon } from './Icon';
import { SiteFooter } from './SiteFooter';
import { formatCompact, formatDate } from '../lib/format';
import { assetHref, interceptSpaClick, labHrefWithMode, routeHref } from '../lib/router';

const MODES: Array<{
  mode: DraftMode;
  index: string;
  title: string;
  body: string;
  meta: string[];
  icon: 'crosshair' | 'users' | 'layers';
}> = [
  {
    mode: 'captains',
    index: '01',
    title: 'Captains Mode',
    body: 'Run the full 24-action draft. Picks, bans, first-pick choice, undo and a live read of both lineups.',
    meta: ['24 actions', '7 bans per side', 'Verified order'],
    icon: 'crosshair',
  },
  {
    mode: 'quick',
    index: '02',
    title: 'Quick Draft',
    body: 'Place all ten heroes, assign flexible positions and compare both compositions without the ban phase.',
    meta: ['10 slots', 'Flexible roles', 'Instant analysis'],
    icon: 'users',
  },
  {
    mode: 'allpick',
    index: '03',
    title: 'Ranked All Pick',
    body: 'A phase-aware assistant for 2 / 2 / 1 revealed picks. It never pretends to see a hidden selection.',
    meta: ['3 pick phases', '16 known bans', 'Honest visibility'],
    icon: 'layers',
  },
];

/** Two portraits, hard-coded so the homepage never downloads the hero dataset. */
const SAMPLE = {
  silencer: { name: 'Silencer', portrait: 'heroes/silencer.png', note: 'Answering Storm Spirit' },
  storm: { name: 'Storm Spirit', portrait: 'heroes/storm_spirit.png', note: 'Mobility-reliant core' },
};

const EVIDENCE_CLASSES = [
  {
    key: 'statistical',
    label: 'Statistical evidence',
    body: 'Observed matchup outcomes with a game count, Wilson interval and confidence band. Small samples shrink toward 50%.',
  },
  {
    key: 'curated',
    label: 'Curated synergy',
    body: 'Editorially reviewed hero combinations. Useful for drafting, but not a win rate and never presented as one.',
  },
  {
    key: 'mechanical',
    label: 'Mechanically inferred',
    body: `Ability interactions such as silence into a mobility core or Break into a passive. Reviewed for ${DATASET.gamePatch}, not mined as statistics.`,
  },
];

const ROLES = [
  ['01', 'Carry', 'Safe lane'],
  ['02', 'Mid', 'Tempo'],
  ['03', 'Offlane', 'Space'],
  ['04', 'Soft support', 'Roam'],
  ['05', 'Hard support', 'Protect'],
];

export function HomePage({
  onOpenLab,
  onOpenMeta,
  onOpenBlitz,
  onOpenData,
}: {
  onOpenLab: (mode?: DraftMode) => void;
  onOpenMeta?: () => void;
  onOpenBlitz?: () => void;
  onOpenData: (event?: { currentTarget: HTMLElement }) => void;
}) {
  const generated = formatDate(DATASET.generatedAt);
  return (
    <div className="site">
      <header className="site-header">
        <button type="button"
          className="brand-button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'auto' })}
          aria-label="NaaB Smurf home"
        >
          <BrandLockup />
        </button>
        <nav className="site-nav" aria-label="Main">
          {SITE.headerNav.map((link) => (
            <a key={link.href} href={link.href}>
              {link.label}
            </a>
          ))}
          <span className="patch-pill" title={`Rules and curated mechanics reviewed for ${DATASET.gamePatch}`}>
            <i aria-hidden="true" />
            Patch {DATASET.gamePatch}
          </span>
          <div className="site-nav__tools">
            {onOpenMeta ? (
              <a
                href={routeHref('meta')}
                className="btn btn--secondary btn--sm site-nav__tool"
                onClick={(event) => interceptSpaClick(event, onOpenMeta)}
              >
                <Icon name="chart" size={14} />
                Meta
              </a>
            ) : null}
            {onOpenBlitz ? (
              <a
                href={routeHref('blitz')}
                className="btn btn--secondary btn--sm site-nav__tool"
                onClick={(event) => interceptSpaClick(event, onOpenBlitz)}
              >
                <Icon name="bolt" size={14} />
                Draft Blitz
              </a>
            ) : null}
            <a
              href={routeHref('lab')}
              className="btn btn--primary btn--sm"
              onClick={(event) => interceptSpaClick(event, () => onOpenLab())}
            >
              Open Draft Lab
              <Icon name="arrowRight" size={15} />
            </a>
          </div>
        </nav>
      </header>

      <main id="main" tabIndex={-1}>
        <section className="home-hero">
          <div className="home-hero__copy">
            <p className="eyebrow">
              <span className="eyebrow__line" />
              NaaB Smurf · Dota 2 Draft Lab
            </p>
            <h1>
              Read the draft.
              <br />
              <span>Make the pick.</span>
            </h1>
            <p className="hero-lead">
              Explore hero matchups, discover powerful synergies, understand team compositions, and make
              smarter Dota 2 draft decisions. Every call shows its matchup, mechanic and trade-off — not
              just a win rate.
            </p>
            <div className="hero-actions">
              <a
                href={routeHref('lab')}
                className="btn btn--primary btn--lg"
                onClick={(event) => interceptSpaClick(event, () => onOpenLab())}
              >
                Open Draft Lab
                <Icon name="arrowRight" size={17} />
              </a>
              <a className="btn btn--secondary btn--lg" href="#dota2">
                <Icon name="layers" size={17} />
                Explore Dota 2
              </a>
            </div>
            {onOpenMeta || onOpenBlitz ? (
              <div className="hero-tools" role="group" aria-label="Additional tools">
                {onOpenMeta ? (
                  <a
                    href={routeHref('meta')}
                    className="btn btn--secondary btn--sm hero-tool"
                    onClick={(event) => interceptSpaClick(event, onOpenMeta)}
                  >
                    <Icon name="chart" size={14} />
                    Meta Snapshot
                  </a>
                ) : null}
                {onOpenBlitz ? (
                  <a
                    href={routeHref('blitz')}
                    className="btn btn--secondary btn--sm hero-tool"
                    onClick={(event) => interceptSpaClick(event, onOpenBlitz)}
                  >
                    <Icon name="bolt" size={14} />
                    Draft Blitz
                  </a>
                ) : null}
              </div>
            ) : null}
            <div className="hero-stats" role="group" aria-label="Dataset summary">
              <div>
                <strong>{DATASET.heroCount}</strong>
                <span>heroes in pool</span>
              </div>
              <div>
                <strong>{formatCompact(DATASET.totalMatchupGames)}</strong>
                <span>matchup games</span>
              </div>
              <div>
                <strong>{DATASET.matchupDirections.toLocaleString('en-US')}</strong>
                <span>directional pairs</span>
              </div>
            </div>
            <p className="hero-footnote">
              <Icon name="lock" size={14} />
              Opens in Quick Draft · static, private and fast. No account, no upload, no server
              round-trip.
            </p>
          </div>
          <HeroScene />
          <div className="home-hero__rail" aria-hidden="true">
            <span>CM SEQUENCE / 7.40+</span>
            <i />
            <span>PATCH {DATASET.gamePatch}</span>
          </div>
        </section>

        <section className="dota-section" id="dota2">
          <div className="dota-section__copy">
            <p className="eyebrow">
              <span className="eyebrow__line" />
              The game behind the draft
            </p>
            <h2>Dota 2 is won before the horn.</h2>
            <p>
              Two sides, five roles and a hero pool deep enough that preparation matters more than reflex.
              Captains Mode turns that preparation into a 24-action conversation: seven bans each, five
              picks each, and a first-pick choice that shapes every answer after it.
            </p>
            <p>
              A draft is a contract of strengths and sacrifices. Pick too much greed and the early map
              collapses. Pick only control and the damage never arrives. NaaB Smurf exists to make those
              trade-offs legible before the clock starts.
            </p>
            <div className="dota-facts" role="group" aria-label="Dota 2 draft facts">
              <div>
                <strong>2</strong>
                <span>Radiant &amp; Dire</span>
              </div>
              <div>
                <strong>5</strong>
                <span>roles per team</span>
              </div>
              <div>
                <strong>7</strong>
                <span>bans per side</span>
              </div>
              <div>
                <strong>24</strong>
                <span>Captains Mode actions</span>
              </div>
            </div>
            <a
              href={labHrefWithMode('captains')}
              className="btn btn--secondary"
              onClick={(event) => interceptSpaClick(event, () => onOpenLab('captains'))}
            >
              See it in the Draft Lab
              <Icon name="arrowRight" size={15} />
            </a>
          </div>

          <div className="dota-map" aria-hidden="true">
            <div className="dota-map__head">
              <span className="is-radiant">RADIANT</span>
              <span>CAPTAINS MODE · {DATASET.gamePatch}</span>
              <span className="is-dire">DIRE</span>
            </div>
            <div className="dota-map__body">
              <div className="dota-map__side is-radiant">
                {ROLES.map(([num, role, lane]) => (
                  <div key={role} className="dota-map__slot">
                    <span className="dota-map__role">
                      <b>P{num}</b>
                      {role}
                    </span>
                    <span className="dota-map__lane">{lane}</span>
                    <i />
                  </div>
                ))}
              </div>
              <div className="dota-map__center">
                <span className="dota-map__turn">RADIANT BAN</span>
                <div className="dota-map__timer">0:30</div>
                <div className="dota-map__bans">
                  {Array.from({ length: 7 }, (_, index) => (
                    <i key={`r${index}`} className="is-radiant" />
                  ))}
                  {Array.from({ length: 7 }, (_, index) => (
                    <i key={`d${index}`} className="is-dire" />
                  ))}
                </div>
                <span className="dota-map__phase">BAN PHASE 1 / 3</span>
              </div>
              <div className="dota-map__side is-dire">
                {ROLES.map(([num, role, lane]) => (
                  <div key={role} className="dota-map__slot">
                    <i />
                    <span className="dota-map__lane">{lane}</span>
                    <span className="dota-map__role">
                      <b>P{num}</b>
                      {role}
                    </span>
                  </div>
                ))}
              </div>
            </div>
            <div className="dota-map__foot">
              <span>First pick selectable</span>
              <span>Illegal actions blocked</span>
              <span>Undo / redo</span>
            </div>
          </div>
        </section>

        <section className="mode-deck" id="draft-lab" aria-label="Draft modes">
          <div className="section-intro">
            <p className="eyebrow">The Draft Lab</p>
            <h2>Three ways into the draft.</h2>
            <p className="section-intro__lead">
              Start with the full Captains Mode sequence, place both lineups in Quick Draft, or work from
              only the information Ranked All Pick actually reveals. One engine, one evidence standard.
            </p>
          </div>
          <div className="mode-grid">
            {MODES.map((mode) => (
              <a
                key={mode.mode}
                href={labHrefWithMode(mode.mode)}
                className="mode-card"
                onClick={(event) => interceptSpaClick(event, () => onOpenLab(mode.mode))}
              >
                <span className="mode-card__top">
                  <span className="mode-card__icon">
                    <Icon name={mode.icon} size={19} />
                  </span>
                  <span className="mode-card__index">{mode.index}</span>
                </span>
                <strong>{mode.title}</strong>
                <p>{mode.body}</p>
                <span className="mode-card__meta">
                  {mode.meta.map((meta) => (
                    <span key={meta}>{meta}</span>
                  ))}
                </span>
                <span className="mode-card__cta">
                  Open mode
                  <Icon name="arrowRight" size={15} />
                </span>
              </a>
            ))}
          </div>
          {onOpenMeta || onOpenBlitz ? (
            <div className="companion-grid">
              {onOpenMeta ? (
                <a
                  href={routeHref('meta')}
                  className="companion-card"
                  onClick={(event) => interceptSpaClick(event, onOpenMeta)}
                >
                  <span className="companion-card__icon">
                    <Icon name="chart" size={18} />
                  </span>
                  <div>
                    <strong>Meta Snapshot</strong>
                    <p>
                      Browse rolling OpenDota public win rates and pro pick/ban priority across roles and primary attributes.
                    </p>
                  </div>
                  <span className="mode-card__cta">
                    View Meta
                    <Icon name="arrowRight" size={15} />
                  </span>
                </a>
              ) : null}
              {onOpenBlitz ? (
                <a
                  href={routeHref('blitz')}
                  className="companion-card"
                  onClick={(event) => interceptSpaClick(event, onOpenBlitz)}
                >
                  <span className="companion-card__icon">
                    <Icon name="bolt" size={18} />
                  </span>
                  <div>
                    <strong>Draft Blitz</strong>
                    <p>
                      Beat the countdown clock on counter picks and signature combos (+4s hit / -5s miss) with real ability explanations.
                    </p>
                  </div>
                  <span className="mode-card__cta">
                    Play Blitz
                    <Icon name="arrowRight" size={15} />
                  </span>
                </a>
              ) : null}
            </div>
          ) : null}
        </section>

        <section className="method-section" id="method">
          <div className="method-copy">
            <p className="eyebrow">Explainable by construction</p>
            <h2>Every call carries its evidence.</h2>
            <p>
              A recommendation is a chain of reasons: a matchup sample, a lane model, a mechanical
              answer, role fit, a composition gap. Open any call to see the chain — and exactly how
              much confidence the data supports.
            </p>
            <ul className="proof-list">
              <li>
                <span>
                  <Icon name="chart" size={17} />
                </span>
                <div>
                  <strong>Statistical evidence stays statistical.</strong>
                  <p>Game counts, confidence bands and dataset stamps are attached to every matchup read.</p>
                </div>
              </li>
              <li>
                <span>
                  <Icon name="bolt" size={17} />
                </span>
                <div>
                  <strong>Mechanics are labelled as mechanics.</strong>
                  <p>Curated ability interactions are separate from observed outcomes — and never dressed up as data.</p>
                </div>
              </li>
              <li>
                <span>
                  <Icon name="shield" size={17} />
                </span>
                <div>
                  <strong>No fake win probability.</strong>
                  <p>Draft Advantage compares composition, matchups and synergy. It does not claim to know who wins.</p>
                </div>
              </li>
            </ul>
          </div>
          <div className="sample-read">
            <div className="sample-read__head">
              <span className="evidence evidence--curated">
                <Icon name="spark" size={12} />
                Example read · mechanical
              </span>
              <span className="sample-read__tag">Illustrative</span>
            </div>
            <div className="sample-read__heroes">
              <div className="sample-hero">
                <img src={assetHref(SAMPLE.silencer.portrait)} alt="" width="256" height="144" loading="lazy" />
                <span>
                  <strong>{SAMPLE.silencer.name}</strong>
                  <small>{SAMPLE.silencer.note}</small>
                </span>
              </div>
              <span className="sample-read__vs">into</span>
              <div className="sample-read__target">
                <img src={assetHref(SAMPLE.storm.portrait)} alt="" width="256" height="144" loading="lazy" />
                <span>
                  <strong>{SAMPLE.storm.name}</strong>
                  <small>{SAMPLE.storm.note}</small>
                </span>
              </div>
            </div>
            <p className="sample-read__reason">
              <Icon name="bolt" size={15} />
              Global Silence closes the window Storm needs to re-position through Ball Lightning.
              Last Word adds pressure on a committed dive.
            </p>
            <div className="sample-read__signals">
              <span>Answers mobility</span>
              <span>Punishes commitment</span>
              <span>Draft Fit, not win rate</span>
            </div>
            <div className="sample-read__foot">
              <span>Confidence: curated mechanic</span>
              <button type="button" onClick={onOpenData}>
                How evidence is labelled
                <Icon name="arrowRight" size={13} />
              </button>
            </div>
          </div>
        </section>

        <section className="data-section" id="data">
          <div className="data-section__head">
            <div>
              <p className="eyebrow">Data, without theatre</p>
              <h2>A sample you can inspect.</h2>
            </div>
            <button type="button" className="btn btn--secondary" onClick={onOpenData}>
              <Icon name="book" size={16} />
              Read data &amp; method
            </button>
          </div>
          <p className="data-section__lead">
            Matchup outcomes come from OpenDota&apos;s public parsed-match sample. The dataset is versioned,
            stamped with its retrieval date and generated on {generated}. Curated mechanics are kept
            separate from the numbers, and every limitation is visible in the product.
          </p>
          <div className="data-grid">
            <div className="data-stat">
              <span>Game version</span>
              <strong>{DATASET.gamePatch}</strong>
              <small>Verified {formatDate(DATASET.patchVerifiedAt)} · stats patch {DATASET.patch}</small>
            </div>
            <div className="data-stat">
              <span>Dataset updated</span>
              <strong>{formatDate(DATASET.generatedAt)}</strong>
              <small>{DATASET.id}</small>
            </div>
            <div className="data-stat">
              <span>Matchup games</span>
              <strong>{DATASET.totalMatchupGames.toLocaleString('en-US')}</strong>
              <small>{DATASET.matchupDirections.toLocaleString('en-US')} directional pairs</small>
            </div>
            <div className="data-stat">
              <span>Hero pool</span>
              <strong>{DATASET.heroCount}</strong>
              <small>{DATASET.cmHeroCount} Captains Mode enabled</small>
            </div>
          </div>

          <div className="patch-alignment">
            <Icon name="alert" size={16} />
            <div>
              <strong>Patch alignment, stated precisely</strong>
              <p>
                The statistical dataset was retrieved on {formatDate(DATASET.sourceRetrievedAt)} for patch{' '}
                {DATASET.patch}. OpenDota&apos;s matchup and hero aggregates are rolling and are not
                patch-filtered, so some underlying matches predate {DATASET.patch} and none are isolated to{' '}
                {DATASET.gamePatch}. Rules and curated mechanics were separately reviewed for{' '}
                {DATASET.gamePatch} on {formatDate(DATASET.patchVerifiedAt)}. The UI never presents the
                sample as {DATASET.gamePatch}-only win rates.
              </p>
            </div>
          </div>

          <div className="evidence-classes">
            {EVIDENCE_CLASSES.map((item) => (
              <div key={item.key} className={`evidence-class evidence-class--${item.key}`}>
                <span className="evidence-class__tag">
                  <Icon name={item.key === 'statistical' ? 'chart' : item.key === 'curated' ? 'spark' : 'bolt'} size={12} />
                  {item.label}
                </span>
                <p>{item.body}</p>
              </div>
            ))}
          </div>

          <div className="limit-grid">
            <div>
              <Icon name="info" size={16} />
              <strong>All ranks only</strong>
              <p>No bracket split is shipped or simulated; every matchup read discloses its all-rank sample.</p>
            </div>
            <div>
              <Icon name="clock" size={16} />
              <strong>Rolling public sample</strong>
              <p>OpenDota does not publish the exact window for matchup endpoints. The retrieval date is always shown.</p>
            </div>
            <div>
              <Icon name="layers" size={16} />
              <strong>Synergy is modelled</strong>
              <p>No allied-pair win rates are available, so synergy is mechanical or compositional — never statistical.</p>
            </div>
          </div>
        </section>

        <section className="closing-cta">
          <div className="closing-cta__mark" aria-hidden="true">
            <Icon name="crosshair" size={30} />
          </div>
          <p className="eyebrow">The table is set</p>
          <h2>Your next draft starts here.</h2>
          <p>Build the lineup. Ask why. Make the pick with the evidence in front of you.</p>
          <a
            href={routeHref('lab')}
            className="btn btn--primary btn--lg"
            onClick={(event) => interceptSpaClick(event, () => onOpenLab())}
          >
            Open the Draft Lab
            <Icon name="arrowRight" size={17} />
          </a>
        </section>
      </main>

      <SiteFooter
        onOpenLab={onOpenLab}
        onOpenMeta={onOpenMeta}
        onOpenBlitz={onOpenBlitz}
        onOpenData={onOpenData}
      />
    </div>
  );
}
