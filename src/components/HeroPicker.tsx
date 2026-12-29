import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { HEROES, heroProfile } from '../data';
import { rankCandidates, type AnalysisContext } from '../domain/analysis';
import type { Attribute, Hero, Position, Side } from '../domain/types';
import { preferredPositionsFor, type DraftState } from '../domain/draft';
import { matchesMechanicFilter, MECHANIC_FILTERS, type MechanicFilterId } from '../domain/rules';
import { ATTRIBUTE_META, InlineNote } from './Bits';
import { CustomSelect } from './CustomSelect';
import { Icon } from './Icon';
import { writeDraftDrag } from '../lib/draftDrag';
import { isSlashShortcut } from '../lib/keyboard';
import { assetHref } from '../lib/router';

const ROLES = ['Carry', 'Support', 'Initiator', 'Disabler', 'Durable', 'Escape', 'Nuker', 'Pusher'];
const ATTRIBUTES: Attribute[] = ['str', 'agi', 'int', 'all'];

type UsedState = 'picked' | 'banned';

export function HeroPicker({
  state,
  activeSide,
  context,
  targetPosition,
  replaceHeroId,
  targetLabel,
  targetDetail,
  focusSignal,
  onSelect,
  onTargetSide,
}: {
  state: DraftState;
  activeSide: Side;
  context?: AnalysisContext;
  targetPosition?: Position;
  /** Occupant of the replace target slot, excluded from fit evaluation. */
  replaceHeroId?: number | null;
  targetLabel: string;
  targetDetail: string;
  focusSignal: number;
  onSelect: (hero: Hero) => void;
  onTargetSide?: (side: Side) => void;
}) {
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [attr, setAttr] = useState<'any' | Attribute>('any');
  const [position, setPosition] = useState<0 | Position>(0);
  const [attack, setAttack] = useState<'all' | 'Melee' | 'Ranged'>('all');
  const [role, setRole] = useState('all');
  const [mechanic, setMechanic] = useState<MechanicFilterId>('any');
  const [cmOnly, setCmOnly] = useState(false);
  const [sortByFit, setSortByFit] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [draggingHeroId, setDraggingHeroId] = useState<number | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const lastFocus = useRef(0);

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

  useEffect(() => {
    if (!focusSignal || focusSignal === lastFocus.current) return;
    lastFocus.current = focusSignal;
    // On wide layouts the picker column is already visible; yanking focus to
    // the search (and centering it in view) whenever a board slot is
    // activated would steal it from the slot the user just used. Only
    // rescue focus when the single-column layout actually hides the picker.
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 1279px)').matches === false) return;
    searchRef.current?.focus();
    const reducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    searchRef.current?.scrollIntoView({ block: 'center', behavior: reducedMotion ? 'auto' : 'smooth' });
  }, [focusSignal]);

  const used = useMemo(() => {
    const map = new Map<number, UsedState>();
    for (const side of ['radiant', 'dire'] as const) {
      for (const pick of state[side].picks) if (pick) map.set(pick.heroId, 'picked');
      for (const ban of state[side].bans) map.set(ban, 'banned');
    }
    for (const ban of state.allPick.bans) if (!map.has(ban)) map.set(ban, 'banned');
    return map;
  }, [state]);

  const fitById = useMemo(() => {
    if (!sortByFit) return null;
    const ranked = rankCandidates(state, activeSide, context, {
      position: position || targetPosition || null,
      limit: HEROES.length,
      // Only when the fit position is the replace slot itself; a manual
      // position filter elsewhere is an addition read.
      replaceHeroId: !position || position === targetPosition ? replaceHeroId : null,
    });
    return new Map(ranked.picks.map((item) => [item.hero.id, item.score]));
  }, [sortByFit, state, activeSide, context, position, targetPosition, replaceHeroId]);

  const filtered = useMemo(() => {
    const needle = deferredQuery.trim().toLowerCase();
    return HEROES.filter((hero) => {
      if (needle) {
        const haystack = `${hero.name} ${hero.aliases.join(' ')}`.toLowerCase();
        if (!haystack.includes(needle)) return false;
      }
      if (attr !== 'any' && hero.attr !== attr) return false;
      if (attack !== 'all' && hero.attack !== attack) return false;
      if (role !== 'all' && !hero.roles.includes(role)) return false;
      if (position !== 0 && !heroProfile(hero).positions[position]) return false;
      if (!matchesMechanicFilter(heroProfile(hero), mechanic)) return false;
      if (cmOnly && !hero.cmEnabled) return false;
      return true;
    }).sort((a, b) => {
      if (fitById) {
        const scoreA = fitById.get(a.id) ?? -1;
        const scoreB = fitById.get(b.id) ?? -1;
        if (scoreB !== scoreA) return scoreB - scoreA;
      }
      return a.name.localeCompare(b.name);
    });
  }, [deferredQuery, attr, attack, role, position, mechanic, cmOnly, fitById]);

  const hasFilters =
    query.trim().length > 0 ||
    attr !== 'any' ||
    position !== 0 ||
    attack !== 'all' ||
    role !== 'all' ||
    mechanic !== 'any' ||
    cmOnly;
  const advancedFilterCount =
    (position !== 0 ? 1 : 0) +
    (attack !== 'all' ? 1 : 0) +
    (role !== 'all' ? 1 : 0) +
    (mechanic !== 'any' ? 1 : 0) +
    (cmOnly ? 1 : 0);
  const clearFilters = () => {
    setQuery('');
    setAttr('any');
    setPosition(0);
    setAttack('all');
    setRole('all');
    setMechanic('any');
    setCmOnly(false);
    // The clear control unmounts once filters are empty; land on search.
    searchRef.current?.focus();
  };

  const available = filtered.filter(
    (hero) => !used.has(hero.id) && (state.mode !== 'captains' || hero.cmEnabled),
  ).length;
  const cmCount = useMemo(() => HEROES.filter((hero) => hero.cmEnabled).length, []);

  return (
    <section className="picker" aria-label="Hero picker" data-filters-open={filtersOpen ? 'true' : 'false'}>
      <header className="picker__head">
        <div>
          <span className="eyebrow">Hero pool</span>
          <h2>Choose a hero</h2>
        </div>
        <span className="picker__count" aria-live="polite">
          {available}
          <small>ready</small>
        </span>
      </header>

      <div className="picker-target">
        <span className="picker-target__icon">
          <Icon name="target" size={16} />
        </span>
        <div>
          <strong>{targetLabel}</strong>
          <p>{targetDetail}</p>
        </div>
        {onTargetSide ? (
          <div className="side-switch" role="group" aria-label="Team to add heroes to">
            <button
              type="button"
              className={activeSide === 'radiant' ? 'is-active is-radiant' : ''}
              onClick={() => onTargetSide('radiant')}
              aria-pressed={activeSide === 'radiant'}
            >
              Radiant
            </button>
            <button
              type="button"
              className={activeSide === 'dire' ? 'is-active is-dire' : ''}
              onClick={() => onTargetSide('dire')}
              aria-pressed={activeSide === 'dire'}
            >
              Dire
            </button>
          </div>
        ) : null}
      </div>

      <div className="picker-search">
        <Icon name="search" size={17} />
        <input
          ref={searchRef}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search hero or alias…"
          aria-label="Search heroes by name or alias"
          autoComplete="off"
        />
        {query ? (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              searchRef.current?.focus();
            }}
            aria-label="Clear search"
          >
            <Icon name="close" size={14} />
          </button>
        ) : (
          <kbd>/</kbd>
        )}
      </div>

      <div className="filter-attr" role="group" aria-label="Primary attribute">
        <button
          type="button"
          className={attr === 'any' ? 'is-active' : ''}
          onClick={() => setAttr('any')}
          aria-pressed={attr === 'any'}
        >
          All
        </button>
        {ATTRIBUTES.map((attribute) => (
          <button
            key={attribute}
            type="button"
            className={[attr === attribute ? 'is-active' : '', 'attr-filter', `attr-filter--${attribute}`]
              .filter(Boolean)
              .join(' ')}
            onClick={() => setAttr(attribute)}
            aria-pressed={attr === attribute}
            aria-label={ATTRIBUTE_META[attribute].label}
            title={ATTRIBUTE_META[attribute].label}
          >
            <i aria-hidden="true" />
            {ATTRIBUTE_META[attribute].short}
          </button>
        ))}
      </div>

      <div className="filter-selects" id="picker-filters">
        <label>
          <span>Position</span>
          <CustomSelect
            ariaLabel="Position"
            value={String(position)}
            menuMinWidth={154}
            options={[
              { value: '0', label: 'Any', optionLabel: 'Any position' },
              { value: '1', label: 'P1 · Carry' },
              { value: '2', label: 'P2 · Mid' },
              { value: '3', label: 'P3 · Offlane' },
              { value: '4', label: 'P4 · Soft support' },
              { value: '5', label: 'P5 · Hard support' },
            ]}
            onChange={(next) => setPosition(Number(next) as 0 | Position)}
          />
        </label>
        <label>
          <span>Attack</span>
          <CustomSelect
            ariaLabel="Attack"
            value={attack}
            menuMinWidth={138}
            options={[
              { value: 'all', label: 'Any', optionLabel: 'All attack types' },
              { value: 'Melee', label: 'Melee' },
              { value: 'Ranged', label: 'Ranged' },
            ]}
            onChange={(next) => setAttack(next as 'all' | 'Melee' | 'Ranged')}
          />
        </label>
        <label>
          <span>Role</span>
          <CustomSelect
            ariaLabel="Role"
            value={role}
            align="left"
            menuMinWidth={146}
            options={[
              { value: 'all', label: 'Any', optionLabel: 'All hero roles' },
              ...ROLES.map((item) => ({ value: item, label: item })),
            ]}
            onChange={setRole}
          />
        </label>
        <label>
          <span>Mechanic</span>
          <CustomSelect
            ariaLabel="Mechanic"
            value={mechanic}
            align="right"
            menuMinWidth={170}
            options={MECHANIC_FILTERS.map((item) => ({
              value: item.id,
              label: item.id === 'any' ? 'Any' : item.label,
              optionLabel: item.label,
            }))}
            onChange={(next) => setMechanic(next as MechanicFilterId)}
          />
        </label>
      </div>

      <div className="filter-foot">
        <button
          type="button"
          className={
            filtersOpen || advancedFilterCount > 0
              ? 'picker-filters-toggle text-button is-active'
              : 'picker-filters-toggle text-button'
          }
          onClick={() => setFiltersOpen((v) => !v)}
          aria-expanded={filtersOpen}
          aria-controls="picker-filters"
        >
          <Icon name="filter" size={12} />
          Filters
          {advancedFilterCount > 0 ? <b>{advancedFilterCount}</b> : null}
        </button>
        <label className="switch">
          <input type="checkbox" checked={cmOnly} onChange={(event) => setCmOnly(event.target.checked)} />
          <span aria-hidden="true" />
          Captains Mode pool
        </label>
        <button
          type="button"
          className={sortByFit ? 'text-button is-active' : 'text-button'}
          onClick={() => setSortByFit((v) => !v)}
          aria-pressed={sortByFit}
          title="Sort hero grid by contextual Draft Fit for the current side"
        >
          <Icon name="spark" size={12} />
          {sortByFit ? 'Fit order' : 'A–Z'}
        </button>
        {hasFilters ? (
          <button type="button" className="text-button" onClick={clearFilters}>
            Clear filters
            <Icon name="close" size={12} />
          </button>
        ) : (
          <span className="picker__hint">{filtered.length} heroes</span>
        )}
      </div>

      {state.mode === 'allpick' ? (
        <InlineNote tone="neutral">
          Only enter picks you can actually see. Hidden selections are not modelled or guessed.
        </InlineNote>
      ) : null}

      <div className="hero-grid">
        {filtered.map((hero) => {
          const usedState = used.get(hero.id);
          const cmBlocked = !usedState && state.mode === 'captains' && !hero.cmEnabled;
          const canDrag = !usedState && !cmBlocked;
          const naturalRoles = preferredPositionsFor(hero.id).slice(0, 2);
          return (
            <button
              key={hero.id}
              type="button"
              className={`hero-card${usedState ? ` is-${usedState}` : ''}${draggingHeroId === hero.id ? ' is-dragging' : ''}`}
              // aria-disabled (not disabled): activating a card must not drop
              // focus to <body> when the picked hero becomes unavailable.
              // The click handler below guards the unavailable case.
              aria-disabled={Boolean(usedState) || cmBlocked || undefined}
              draggable={canDrag}
              onDragStart={(event) => {
                if (!canDrag) {
                  event.preventDefault();
                  return;
                }
                writeDraftDrag(event.dataTransfer, { kind: 'hero', heroId: hero.id });
                setDraggingHeroId(hero.id);
              }}
              onDragEnd={() => setDraggingHeroId(null)}
              onClick={() => {
                if (usedState || cmBlocked) return;
                onSelect(hero);
                if (query) setQuery('');
              }}
              title={`${hero.name} · Main ${naturalRoles.map((p) => `P${p}`).join('/')} · ${hero.roles.join(', ')} · ${ATTRIBUTE_META[hero.attr].label} · ${hero.attack}${cmBlocked ? ' (outside Captains Mode pool)' : canDrag ? ' · Click or drag to board' : ''}`}
              aria-label={`${hero.name}, ${ATTRIBUTE_META[hero.attr].label}, ${hero.attack}, main ${naturalRoles.map((p) => `P${p}`).join('/')}, ${hero.roles.join(', ')}${usedState ? `, already ${usedState}` : cmBlocked ? ', outside Captains Mode pool' : ''}`}
            >
              <span className="hero-card__art">
                <img src={assetHref(hero.portrait)} alt="" width="256" height="144" loading="lazy" decoding="async" draggable={false} />
                <span className={`hero-card__attr hero-card__attr--${hero.attr}`} title={ATTRIBUTE_META[hero.attr].label}>
                  {ATTRIBUTE_META[hero.attr].short}
                </span>
                {fitById && !usedState && fitById.has(hero.id) ? (
                  <span className="hero-card__fit" title={`Draft Fit ${fitById.get(hero.id)}`}>
                    {fitById.get(hero.id)}
                  </span>
                ) : !usedState && naturalRoles.length ? (
                  <span className="hero-card__roles" title={`Typical roles: ${naturalRoles.map((p) => `P${p}`).join(', ')}`}>
                    {naturalRoles.map((p) => `P${p}`).join('/')}
                  </span>
                ) : null}
                {usedState ? (
                  <span className="hero-card__state">
                    <Icon name={usedState === 'banned' ? 'ban' : 'check'} size={12} />
                    {usedState === 'banned' ? 'Banned' : 'Picked'}
                  </span>
                ) : null}
              </span>
              <span className="hero-card__name">{hero.name}</span>
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <div className="picker-empty">
          <Icon name="search" size={22} />
          <strong>No heroes match.</strong>
          <p>Try an alias, clear a filter, or widen the position search.</p>
          <button type="button" className="btn btn--secondary btn--sm" onClick={clearFilters}>Clear filters</button>
        </div>
      ) : null}

      {cmCount < HEROES.length ? (
        <p className="picker__footer">
          {cmCount} of {HEROES.length} heroes are enabled in Captains Mode in this patch.
        </p>
      ) : null}
    </section>
  );
}
