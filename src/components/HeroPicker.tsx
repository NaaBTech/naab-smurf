import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { HEROES, heroProfile } from '../data';
import type { Attribute, Hero, Position, Side } from '../domain/types';
import type { DraftState } from '../domain/draft';
import { ATTRIBUTE_META, InlineNote } from './Bits';
import { Icon } from './Icon';
import { assetHref } from '../lib/router';

const ROLES = ['Carry', 'Support', 'Initiator', 'Disabler', 'Durable', 'Escape', 'Nuker', 'Pusher'];
const ATTRIBUTES: Attribute[] = ['str', 'agi', 'int', 'all'];

type UsedState = 'picked' | 'banned';

export function HeroPicker({
  state,
  activeSide,
  targetLabel,
  targetDetail,
  focusSignal,
  onSelect,
  onTargetSide,
}: {
  state: DraftState;
  activeSide: Side;
  targetLabel: string;
  targetDetail: string;
  focusSignal: number;
  onSelect: (hero: Hero) => void;
  onTargetSide?: (side: Side) => void;
}) {
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [attr, setAttr] = useState<'all' | Attribute>('all');
  const [position, setPosition] = useState<0 | Position>(0);
  const [attack, setAttack] = useState<'all' | 'Melee' | 'Ranged'>('all');
  const [role, setRole] = useState('all');
  const [cmOnly, setCmOnly] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const lastFocus = useRef(0);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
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
    searchRef.current?.focus();
    searchRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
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

  const filtered = useMemo(() => {
    const needle = deferredQuery.trim().toLowerCase();
    return HEROES.filter((hero) => {
      if (needle) {
        const haystack = `${hero.name} ${hero.aliases.join(' ')}`.toLowerCase();
        if (!haystack.includes(needle)) return false;
      }
      if (attr !== 'all' && hero.attr !== attr) return false;
      if (attack !== 'all' && hero.attack !== attack) return false;
      if (role !== 'all' && !hero.roles.includes(role)) return false;
      if (position !== 0 && !heroProfile(hero).positions[position]) return false;
      if (cmOnly && !hero.cmEnabled) return false;
      return true;
    }).sort((a, b) => a.name.localeCompare(b.name));
  }, [deferredQuery, attr, attack, role, position, cmOnly]);

  const hasFilters =
    query.trim().length > 0 || attr !== 'all' || position !== 0 || attack !== 'all' || role !== 'all' || cmOnly;
  const clearFilters = () => {
    setQuery('');
    setAttr('all');
    setPosition(0);
    setAttack('all');
    setRole('all');
    setCmOnly(false);
  };

  const available = filtered.filter((hero) => !used.has(hero.id)).length;
  const cmCount = useMemo(() => HEROES.filter((hero) => hero.cmEnabled).length, []);

  return (
    <section className="picker" aria-label="Hero picker">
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
              className={activeSide === 'radiant' ? 'is-active is-radiant' : ''}
              onClick={() => onTargetSide('radiant')}
              aria-pressed={activeSide === 'radiant'}
            >
              Rad
            </button>
            <button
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
          <button onClick={() => setQuery('')} aria-label="Clear search">
            <Icon name="close" size={14} />
          </button>
        ) : (
          <kbd>/</kbd>
        )}
      </div>

      <div className="filter-attr" role="group" aria-label="Primary attribute">
        <button className={attr === 'all' ? 'is-active' : ''} onClick={() => setAttr('all')}>
          All
        </button>
        {ATTRIBUTES.map((attribute) => (
          <button
            key={attribute}
            className={`${attr === attribute ? 'is-active' : ''} attr-filter attr-filter--${attribute}`}
            onClick={() => setAttr(attribute)}
            title={ATTRIBUTE_META[attribute].label}
          >
            <i aria-hidden="true" />
            {ATTRIBUTE_META[attribute].short}
          </button>
        ))}
      </div>

      <div className="filter-selects">
        <label>
          <span>Position</span>
          <select value={position} onChange={(event) => setPosition(Number(event.target.value) as 0 | Position)}>
            <option value={0}>Any</option>
            <option value={1}>P1 · Carry</option>
            <option value={2}>P2 · Mid</option>
            <option value={3}>P3 · Offlane</option>
            <option value={4}>P4 · Soft support</option>
            <option value={5}>P5 · Hard support</option>
          </select>
        </label>
        <label>
          <span>Attack</span>
          <select value={attack} onChange={(event) => setAttack(event.target.value as 'all' | 'Melee' | 'Ranged')}>
            <option value="all">Any</option>
            <option value="Melee">Melee</option>
            <option value="Ranged">Ranged</option>
          </select>
        </label>
        <label>
          <span>Role</span>
          <select value={role} onChange={(event) => setRole(event.target.value)}>
            <option value="all">Any</option>
            {ROLES.map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="filter-foot">
        <label className="switch">
          <input type="checkbox" checked={cmOnly} onChange={(event) => setCmOnly(event.target.checked)} />
          <span aria-hidden="true" />
          Captains Mode pool
        </label>
        {hasFilters ? (
          <button className="text-button" onClick={clearFilters}>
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
          return (
            <button
              key={hero.id}
              className={`hero-card${usedState ? ` is-${usedState}` : ''}`}
              disabled={Boolean(usedState)}
              onClick={() => onSelect(hero)}
              title={`${hero.name} · ${hero.roles.join(', ')} · ${ATTRIBUTE_META[hero.attr].label} · ${hero.attack}`}
              aria-label={`${hero.name}, ${ATTRIBUTE_META[hero.attr].label}, ${hero.attack}, ${hero.roles.join(', ')}${usedState ? `, already ${usedState}` : ''}`}
            >
              <span className="hero-card__art">
                <img src={assetHref(hero.portrait)} alt="" width="256" height="144" loading="lazy" decoding="async" />
                <span className={`hero-card__attr hero-card__attr--${hero.attr}`} title={ATTRIBUTE_META[hero.attr].label}>
                  {ATTRIBUTE_META[hero.attr].short}
                </span>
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
          <button className="btn btn--secondary btn--sm" onClick={clearFilters}>Clear filters</button>
        </div>
      ) : null}

      <p className="picker__footer">
        Portraits: Valve. Hero data and aliases from OpenDota.{' '}
        {cmCount === HEROES.length
          ? `All ${HEROES.length} heroes are Captains Mode enabled in this patch.`
          : `${cmCount} of ${HEROES.length} heroes are Captains Mode enabled in this patch.`}
      </p>
    </section>
  );
}
