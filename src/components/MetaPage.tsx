import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import '../styles/pages.css';
import { DATASET } from '../data/dataset';
import { filterMetaEntries, metaHighlights, type MetaView } from '../domain/meta';
import { MECHANIC_FILTERS, POSITION_LABELS, type MechanicFilterId } from '../domain/rules';
import type { Attribute, Position } from '../domain/types';
import { formatCompact, formatDate } from '../lib/format';
import { isSlashShortcut } from '../lib/keyboard';
import { assetHref } from '../lib/router';
import { ATTRIBUTE_META, AttributeBadge, EmptyState } from './Bits';
import { CustomSelect } from './CustomSelect';
import { Icon } from './Icon';
import { SubpageFooter, SubpageHeader } from './SubpageChrome';

const ATTRIBUTES: Attribute[] = ['str', 'agi', 'int', 'all'];
const POSITIONS: Position[] = [1, 2, 3, 4, 5];

export function MetaPage({
  onHome,
  onOpenLab,
  onOpenMeta,
  onOpenBlitz,
  onOpenData,
}: {
  onHome: () => void;
  onOpenLab: () => void;
  onOpenMeta: () => void;
  onOpenBlitz: () => void;
  onOpenData: (event?: { currentTarget: HTMLElement }) => void;
}) {
  const [view, setView] = useState<MetaView>('pub');
  const [position, setPosition] = useState<0 | Position>(0);
  const [attr, setAttr] = useState<'any' | Attribute>('any');
  const [mechanic, setMechanic] = useState<MechanicFilterId>('any');
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!isSlashShortcut(event)) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      if (document.querySelector('[role="combobox"][aria-expanded="true"]')) return;
      const target = event.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      event.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const highlights = useMemo(() => metaHighlights(), []);
  const rows = useMemo(
    () => filterMetaEntries({ view, position, attr, mechanic, query: deferredQuery }),
    [view, position, attr, mechanic, deferredQuery],
  );

  const hasFilters = position !== 0 || attr !== 'any' || mechanic !== 'any' || query.trim().length > 0;
  const clearFilters = () => {
    setPosition(0);
    setAttr('any');
    setMechanic('any');
    setQuery('');
    // The clear control unmounts once filters are empty; land on search.
    searchRef.current?.focus();
  };

  return (
    <div className="subpage">
      <SubpageHeader
        activeRoute="meta"
        onHome={onHome}
        onOpenLab={() => onOpenLab()}
        onOpenMeta={onOpenMeta}
        onOpenBlitz={onOpenBlitz}
        onOpenData={onOpenData}
      />

      <main className="subpage-main" id="main" tabIndex={-1}>
        <section className="subpage-intro">
          <div>
            <p className="eyebrow">
              <span className="eyebrow__line" />
              OpenDota Rolling Snapshot
            </p>
            <h1>Meta Snapshot</h1>
            <p className="subpage-intro__lead">
              Compare all-rank public win rates against professional contest priority across all {DATASET.heroCount} heroes.
              Numbers come directly from OpenDota&apos;s rolling {DATASET.patch} sample — not{' '}
              {DATASET.gamePatch}-isolated, and without fabricated item builds.
            </p>
          </div>
          <div className="subpage-chips">
            <span className="status-chip status-chip--verified">
              <Icon name="check" size={12} />
              Roles {DATASET.gamePatch}
            </span>
            <button type="button" className="status-chip status-chip--button" onClick={onOpenData}>
              <Icon name="chart" size={12} />
              Stats {DATASET.patch} rolling · {formatDate(DATASET.sourceRetrievedAt)}
            </button>
          </div>
        </section>

        <section className="meta-highlights" aria-label="Snapshot leaders">
          {highlights.topPubWin ? (
            <div className="highlight-card">
              <span className="highlight-card__label">Highest public win rate (≥5k picks)</span>
              <div className="highlight-card__hero">
                <img
                  src={assetHref(highlights.topPubWin.hero.portrait)}
                  alt=""
                  width="256"
                  height="144"
                />
                <div>
                  <strong>{highlights.topPubWin.hero.name}</strong>
                  <span>
                    {((highlights.topPubWin.pubRate ?? 0) * 100).toFixed(1)}% WR ·{' '}
                    {formatCompact(highlights.topPubWin.pubPicks)} picks
                  </span>
                </div>
              </div>
            </div>
          ) : null}

          {highlights.mostContestedPro ? (
            <div className="highlight-card">
              <span className="highlight-card__label">Most contested in pro sample</span>
              <div className="highlight-card__hero">
                <img
                  src={assetHref(highlights.mostContestedPro.hero.portrait)}
                  alt=""
                  width="256"
                  height="144"
                />
                <div>
                  <strong>{highlights.mostContestedPro.hero.name}</strong>
                  <span>
                    {highlights.mostContestedPro.proContested.toLocaleString('en-US')} picks+bans ·{' '}
                    {highlights.mostContestedPro.proRate !== null
                      ? `${(highlights.mostContestedPro.proRate * 100).toFixed(1)}% WR`
                      : 'Small pro sample'}
                  </span>
                </div>
              </div>
            </div>
          ) : null}

          {highlights.mostPickedPub ? (
            <div className="highlight-card">
              <span className="highlight-card__label">Highest public volume</span>
              <div className="highlight-card__hero">
                <img
                  src={assetHref(highlights.mostPickedPub.hero.portrait)}
                  alt=""
                  width="256"
                  height="144"
                />
                <div>
                  <strong>{highlights.mostPickedPub.hero.name}</strong>
                  <span>
                    {formatCompact(highlights.mostPickedPub.pubPicks)} picks (
                    {highlights.mostPickedPub.pubPickShare.toFixed(1)}%)
                  </span>
                </div>
              </div>
            </div>
          ) : null}
        </section>

        <section className="meta-toolbar" aria-label="Meta filters">
          <div className="side-switch" role="group" aria-label="Meta ranking source">
            <button
              type="button"
              className={view === 'pub' ? 'is-active' : ''}
              aria-pressed={view === 'pub'}
              onClick={() => setView('pub')}
            >
              Public Win Rate
            </button>
            <button
              type="button"
              className={view === 'pro' ? 'is-active' : ''}
              aria-pressed={view === 'pro'}
              onClick={() => setView('pro')}
            >
              Pro Contested
            </button>
          </div>

          <div className="picker-search meta-search">
            <Icon name="search" size={16} />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search hero or alias…"
              aria-label="Search meta heroes by name or alias"
              autoComplete="off"
            />
            {query ? (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  searchRef.current?.focus();
                }}
                title="Clear search"
                aria-label="Clear search"
              >
                <Icon name="close" size={14} />
              </button>
            ) : (
              <kbd>/</kbd>
            )}
          </div>

          <div className="position-pills meta-positions" role="group" aria-label="Filter by position">
            <button
              type="button"
              className={position === 0 ? 'is-active' : ''}
              aria-pressed={position === 0}
              onClick={() => setPosition(0)}
            >
              All
            </button>
            {POSITIONS.map((pos) => (
              <button
                key={pos}
                type="button"
                className={position === pos ? 'is-active' : ''}
                aria-pressed={position === pos}
                aria-label={`P${pos} ${POSITION_LABELS[pos]}`}
                title={POSITION_LABELS[pos]}
                onClick={() => setPosition(pos)}
              >
                P{pos}
              </button>
            ))}
          </div>

          <div className="filter-attr meta-attrs" role="group" aria-label="Filter by attribute">
            <button
              type="button"
              className={attr === 'any' ? 'is-active' : ''}
              aria-pressed={attr === 'any'}
              onClick={() => setAttr('any')}
            >
              All
            </button>
            {ATTRIBUTES.map((item) => (
              <button
                key={item}
                type="button"
                className={[attr === item ? 'is-active' : '', 'attr-filter', `attr-filter--${item}`]
                  .filter(Boolean)
                  .join(' ')}
                aria-pressed={attr === item}
                aria-label={ATTRIBUTE_META[item].label}
                title={ATTRIBUTE_META[item].label}
                onClick={() => setAttr(item)}
              >
                <i aria-hidden="true" />
                {ATTRIBUTE_META[item].short}
              </button>
            ))}
          </div>

          <div className="meta-mechanic">
            <CustomSelect
              ariaLabel="Filter by mechanic"
              value={mechanic}
              menuMinWidth={184}
              options={MECHANIC_FILTERS.map((item) => ({
                value: item.id,
                label: item.id === 'any' ? 'All mechanics' : item.label,
                optionLabel: item.label,
              }))}
              onChange={(next) => setMechanic(next as MechanicFilterId)}
            />
          </div>

          <div className="meta-toolbar__summary">
            <span aria-live="polite">
              {rows.length} {rows.length === 1 ? 'hero' : 'heroes'}
            </span>
            {hasFilters ? (
              <button type="button" className="text-button" onClick={clearFilters}>
                Clear filters
              </button>
            ) : null}
          </div>
        </section>

        {rows.length === 0 ? (
          <EmptyState
            icon="search"
            title="No heroes match these filters"
            body="Try another position, attribute, or search alias."
            action={
              <button type="button" className="btn btn--secondary btn--sm" onClick={clearFilters}>
                Clear filters
              </button>
            }
          />
        ) : (
          <section className="meta-list" aria-label="Hero meta table">
            {rows.map((entry, index) => {
              const wrPct = entry.pubRate !== null ? entry.pubRate * 100 : null;
              const proWrPct = entry.proRate !== null ? entry.proRate * 100 : null;
              const wrTone =
                wrPct === null ? 'flat' : wrPct >= 52 ? 'high' : wrPct <= 48 ? 'low' : 'even';
              return (
                <article key={entry.hero.id} className="meta-row">
                  <div className="meta-row__hero">
                    <span className="meta-rank">{String(index + 1).padStart(2, '0')}</span>
                    <img
                      src={assetHref(entry.hero.portrait)}
                      alt=""
                      width="256"
                      height="144"
                      loading="lazy"
                      decoding="async"
                    />
                    <div className="meta-row__name">
                      <div>
                        <strong>{entry.hero.name}</strong>
                        <AttributeBadge attr={entry.hero.attr} compact />
                      </div>
                      <span>
                        {entry.positions.slice(0, 3).map((pos) => `P${pos}`).join(' / ')} ·{' '}
                        {entry.profile.damage} · {entry.hero.attack}
                      </span>
                      <p className="meta-row__identity">{entry.profile.identity}</p>
                    </div>
                  </div>

                  <div className="meta-row__stats">
                    <div className="meta-stat">
                      <span>Pub WR</span>
                      <strong className={`meta-wr meta-wr--${wrTone}`}>
                        {wrPct !== null ? `${wrPct.toFixed(1)}%` : 'Thin'}
                      </strong>
                      <small>{formatCompact(entry.pubPicks)} picks</small>
                    </div>
                    <div className="meta-stat">
                      <span>Pro Contested</span>
                      <strong>{entry.proContested.toLocaleString('en-US')}</strong>
                      <small>
                        {entry.proPicks}P / {entry.proBans}B
                        {proWrPct !== null ? ` · ${proWrPct.toFixed(0)}%` : ''}
                      </small>
                    </div>
                  </div>
                </article>
              );
            })}
          </section>
        )}
      </main>

      <SubpageFooter onHome={onHome} onOpenLab={() => onOpenLab()} onOpenData={onOpenData} />
    </div>
  );
}
