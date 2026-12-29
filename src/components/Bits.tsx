import type { ReactNode } from 'react';
import type { Attribute, Confidence, Hero, Side } from '../domain/types';
import { POSITION_LABELS } from '../domain/rules';
// Import from submodules, not the ../data barrel: the barrel builds the full
// matchup table at module scope, which would drag data-matchups into every
// chunk that shares this component (including /meta, which never renders it).
import { abilityIcon, splitAbilityNames } from '../data/abilities';
import { heroProfile } from '../data/heroes';
import { assetHref } from '../lib/router';
import { Icon, type IconName } from './Icon';

export const ATTRIBUTE_META: Record<Attribute, { label: string; short: string }> = {
  str: { label: 'Strength', short: 'STR' },
  agi: { label: 'Agility', short: 'AGI' },
  int: { label: 'Intelligence', short: 'INT' },
  all: { label: 'Universal', short: 'UNI' },
};

const CONFIDENCE_META: Record<Confidence, { label: string; short: string; note: string; level: number }> = {
  strong: {
    label: 'Strong evidence',
    short: 'Strong',
    note: 'Several large matchup samples support this read. Mechanics and role fit remain modelled inputs.',
    level: 4,
  },
  moderate: {
    label: 'Moderate evidence',
    short: 'Moderate',
    note: 'At least one meaningful matchup sample, or a combination of samples and mechanics.',
    level: 3,
  },
  limited: {
    label: 'Limited evidence',
    short: 'Limited',
    note: 'The read leans on a small sample, curated mechanics, or composition logic. Treat it as a prompt, not proof.',
    level: 2,
  },
  insufficient: {
    label: 'Insufficient data',
    short: 'Thin data',
    note: 'No meaningful matchup sample is available yet. Only role, composition and curated mechanics inform this view.',
    level: 1,
  },
};

export function ConfidenceBadge({
  confidence,
  compact = false,
}: {
  confidence: Confidence;
  compact?: boolean;
}) {
  const meta = CONFIDENCE_META[confidence];
  return (
    <span
      className={`confidence confidence--${confidence}`}
      title={meta.note}
      role="img"
      aria-label={`${meta.label}. ${meta.note}`}
    >
      <span className="confidence__dots" aria-hidden="true">
        {[1, 2, 3, 4].map((level) => (
          <i key={level} className={level <= meta.level ? 'is-on' : ''} />
        ))}
      </span>
      {compact ? meta.short : meta.label}
    </span>
  );
}

export function EvidenceBadge({
  evidence,
  children,
}: {
  evidence: 'statistical' | 'modelled' | 'curated';
  children?: ReactNode;
}) {
  const meta = {
    statistical: {
      label: 'Statistical',
      note: 'Observed public-match outcomes for this hero pair. Sample size and confidence are shown.',
      icon: 'chart' as IconName,
    },
    modelled: {
      label: 'Modelled',
      note: 'A transparent heuristic built from role, composition or lane inputs — not observed win rate.',
      icon: 'layers' as IconName,
    },
    curated: {
      label: 'Curated mechanic',
      note: 'A reviewed ability interaction from the current patch notes and hero mechanics.',
      icon: 'bolt' as IconName,
    },
  }[evidence];
  return (
    <span className={`evidence evidence--${evidence}`} title={meta.note}>
      <Icon name={meta.icon} size={12} />
      {children ?? meta.label}
      <span className="sr-only">: {meta.note}</span>
    </span>
  );
}

export function AttributeBadge({ attr, compact = false }: { attr: Attribute; compact?: boolean }) {
  const meta = ATTRIBUTE_META[attr];
  return (
    <span className={`attr attr--${attr}`} title={`${meta.label} hero`}>
      <i aria-hidden="true" />
      {compact ? meta.short : meta.label}
      {compact ? <span className="sr-only"> {meta.label} hero</span> : null}
    </span>
  );
}

export function SideBadge({ side, short = false }: { side: Side; short?: boolean }) {
  return (
    <span className={`side-badge side-badge--${side}`}>
      <Icon name={side} size={13} />
      {short ? (side === 'radiant' ? 'Radiant' : 'Dire') : side === 'radiant' ? 'Radiant' : 'Dire'}
    </span>
  );
}

const CATEGORY_META = {
  strong: { label: 'Strong fit', tone: 'good' },
  solid: { label: 'Solid fit', tone: 'good' },
  situational: { label: 'Situational', tone: 'warn' },
  weak: { label: 'Poor fit', tone: 'bad' },
} as const;

export function CategoryBadge({ category }: { category: keyof typeof CATEGORY_META }) {
  const meta = CATEGORY_META[category];
  return <span className={`category category--${meta.tone}`}>{meta.label}</span>;
}

export function DraftFitRing({
  score,
  size = 48,
  label = 'Draft Fit',
}: {
  score: number;
  size?: number;
  label?: string;
}) {
  const tone = score >= 72 ? 'strong' : score >= 58 ? 'solid' : score >= 45 ? 'situational' : 'weak';
  return (
    <span
      className={`fit-ring fit-ring--${tone}`}
      style={{ width: size, height: size, ['--ring-score' as string]: `${Math.max(0, Math.min(100, score)) * 3.6}deg` }}
      role="img"
      aria-label={`${label} ${score} out of 100`}
    >
      <span className="fit-ring__value">{score}</span>
      <span className="fit-ring__label">{label}</span>
    </span>
  );
}

export function PositionChip({ position, short = false }: { position: 1 | 2 | 3 | 4 | 5; short?: boolean }) {
  return (
    <span className="pos-chip" title={`Position ${position} — ${POSITION_LABELS[position]}`}>
      <b>P{position}</b>
      {short ? (
        <span className="sr-only">Position {POSITION_LABELS[position]}</span>
      ) : (
        <span>{POSITION_LABELS[position].replace(' position', '')}</span>
      )}
    </span>
  );
}

export function FitLabel({ hero, position }: { hero: Hero; position: 1 | 2 | 3 | 4 | 5 }) {
  const positions = heroProfile(hero).positions;
  const affinity = positions[position] ?? 0;
  const tone = affinity >= 0.7 ? 'natural' : affinity >= 0.4 ? 'viable' : 'off';
  const naturalRoles = (Object.entries(positions) as Array<[string, number]>)
    .filter(([, weight]) => weight >= 0.5)
    .sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))
    .slice(0, 2)
    .map(([pos]) => `P${pos}`);
  const roleHint =
    tone === 'natural' || !naturalRoles.length
      ? ''
      : tone === 'off'
        ? ` · usually ${naturalRoles.join('/')}`
        : ` · best ${naturalRoles[0]}`;
  const label =
    tone === 'natural' ? 'Natural role' : tone === 'viable' ? `Viable role${roleHint}` : `Off-role${roleHint}`;
  return (
    <span
      className={`fit-label fit-label--${tone}`}
      title={`Editorial position affinity: ${Math.round(affinity * 100)}%${naturalRoles.length ? ` (main: ${naturalRoles.join(', ')})` : ''}`}
    >
      {label}
      <span className="sr-only">, affinity {Math.round(affinity * 100)}%</span>
    </span>
  );
}

export function EmptyState({
  icon = 'crosshair',
  title,
  body,
  action,
}: {
  icon?: IconName;
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <span className="empty-state__icon">
        <Icon name={icon} size={20} />
      </span>
      <strong>{title}</strong>
      <p>{body}</p>
      {action}
    </div>
  );
}

export function InlineNote({
  children,
  tone = 'info',
  icon = 'info',
}: {
  children: ReactNode;
  tone?: 'info' | 'warn' | 'neutral';
  icon?: IconName;
}) {
  return (
    <div className={`inline-note inline-note--${tone}`}>
      <Icon name={icon} size={15} />
      <div>{children}</div>
    </div>
  );
}

export function AbilityChips({
  abilities,
  compact = false,
  heroSlugs,
}: {
  abilities?: string;
  compact?: boolean;
  heroSlugs?: string[];
}) {
  const names = splitAbilityNames(abilities);
  if (!names.length) return null;
  return (
    <span className={compact ? 'ability-chips ability-chips--compact' : 'ability-chips'}>
      {names.map((name) => {
        const icon = abilityIcon(name, heroSlugs);
        return (
          <span key={name} className="ability-chip" title={`Ability: ${name}`}>
            {icon ? (
              <img src={assetHref(icon)} alt="" width={compact ? 18 : 20} height={compact ? 18 : 20} loading="lazy" decoding="async" />
            ) : (
              <Icon name="bolt" size={12} />
            )}
            <span>{name}</span>
          </span>
        );
      })}
    </span>
  );
}

export { formatCompact, formatDate } from '../lib/format';
