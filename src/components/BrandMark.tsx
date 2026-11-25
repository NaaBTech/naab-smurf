import { useId } from 'react';

/**
 * NaaB Smurf site brand sigil.
 *
 * Used in the header, footer and favicon. The hero uses the separate Dota 2
 * particle emblem sampled from `dotaLogo.ts`; this crest is the NaaB Smurf
 * identity, not a substitute for the game logo. It remains an original drawing.
 */
export function BrandMark({
  className,
  size,
  detailed = false,
}: {
  className?: string;
  size?: number;
  detailed?: boolean;
}) {
  const id = useId().replace(/:/g, '');
  const edge = `edge-${id}`;
  const blade = `blade-${id}`;
  const core = `core-${id}`;
  const glow = `glow-${id}`;
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 240 248"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={edge} x1="34" y1="24" x2="208" y2="226" gradientUnits="userSpaceOnUse">
          <stop stopColor="#f4d2a1" />
          <stop offset="0.28" stopColor="#c98d51" />
          <stop offset="0.52" stopColor="#9a3a3f" />
          <stop offset="0.78" stopColor="#d2354a" />
          <stop offset="1" stopColor="#5f1520" />
        </linearGradient>
        <linearGradient id={blade} x1="64" y1="188" x2="178" y2="52" gradientUnits="userSpaceOnUse">
          <stop stopColor="#4d5564" />
          <stop offset="0.32" stopColor="#b9c4d4" />
          <stop offset="0.58" stopColor="#f5f7fb" />
          <stop offset="0.8" stopColor="#8c98aa" />
          <stop offset="1" stopColor="#414957" />
        </linearGradient>
        <radialGradient id={core} cx="0.36" cy="0.3" r="0.8">
          <stop stopColor="#fff2dc" />
          <stop offset="0.34" stopColor="#f3c281" />
          <stop offset="1" stopColor="#8b5222" />
        </radialGradient>
        <filter id={glow} x="-70%" y="-70%" width="240%" height="240%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
      </defs>

      {/* Draft ring: ticks, arcs and Radiant/Dire anchors. */}
      <circle cx="120" cy="118" r="114" stroke="rgba(255,255,255,.10)" strokeWidth="1" strokeDasharray="1 10" />
      <path d="M35 81a92 92 0 0 1 62-55" stroke="rgba(229,181,116,.42)" strokeWidth="1.3" />
      <path d="M205 155a92 92 0 0 1-62 55" stroke="rgba(226,57,76,.42)" strokeWidth="1.3" />
      <path
        d="M120 2v12M120 222v12M8 118h10M232 118h10M38 34l8 8M202 202l8 8M210 34l-8 8M46 202l-8 8"
        stroke="rgba(255,255,255,.18)"
        strokeWidth="1"
      />

      {/* Crossed blades behind the seal. */}
      <g opacity="0.92">
        <path d="M64 190 176 58" stroke="#05070a" strokeWidth="12" strokeLinecap="round" />
        <path d="M64 190 176 58" stroke={`url(#${blade})`} strokeWidth="6.5" strokeLinecap="round" />
        <path d="M176 190 64 58" stroke="#05070a" strokeWidth="12" strokeLinecap="round" />
        <path d="M176 190 64 58" stroke={`url(#${blade})`} strokeWidth="6.5" strokeLinecap="round" />
        <path d="M58 196 72 182M182 196 168 182" stroke="rgba(229,181,116,.65)" strokeWidth="3" strokeLinecap="round" />
      </g>

      {/* Pointed crest. */}
      <path
        d="M120 20 206 66v84c0 42-36 68-86 90-50-22-86-48-86-90V66Z"
        fill="#080a0e"
        fillOpacity="0.9"
        stroke={`url(#${edge})`}
        strokeWidth="2.6"
      />
      <path
        d="M120 34 194 74v74c0 34-30 56-74 78-44-22-74-44-74-78V74Z"
        stroke="rgba(255,255,255,.10)"
        strokeWidth="1"
      />
      <path d="M120 34v192" stroke="rgba(255,255,255,.07)" strokeWidth="1" />
      <path d="M48 78 192 158" stroke="rgba(255,255,255,.055)" strokeWidth="1" />
      <path d="M192 78 48 158" stroke="rgba(255,255,255,.045)" strokeWidth="1" />

      {/* Central rune seal. */}
      <circle cx="120" cy="124" r="56" fill="#07090d" stroke="rgba(255,255,255,.13)" strokeWidth="1" />
      <circle cx="120" cy="124" r="48" stroke={`url(#${edge})`} strokeWidth="1.4" strokeDasharray="2 6" />
      <g filter={`url(#${glow})`} opacity="0.5">
        <path d="M102 158V102L138 158V102" stroke="#d83046" strokeWidth="12" fill="none" />
      </g>
      <path
        d="M102 158V102L138 158V102"
        stroke={`url(#${blade})`}
        strokeWidth="9"
        strokeLinecap="round"
        strokeLinejoin="miter"
        fill="none"
      />
      <path
        d="M102 158V102L138 158V102"
        stroke="rgba(255,255,255,.32)"
        strokeWidth="1"
        strokeLinecap="round"
        fill="none"
      />
      <path d="M120 172l7 10-7 10-7-10Z" fill={`url(#${core})`} />
      <circle cx="120" cy="124" r="2.6" fill="#fff4e2" />

      {detailed ? (
        <>
          <circle cx="120" cy="118" r="104" stroke="rgba(255,255,255,.045)" strokeWidth="1" />
          <path d="M86 212h68M96 219h48" stroke="rgba(255,255,255,.12)" strokeWidth="1" />
          <path d="M120 10v8M120 218v8M16 118h8M216 118h8" stroke="rgba(229,181,116,.5)" strokeWidth="1" />
        </>
      ) : null}
    </svg>
  );
}

export function BrandLockup({ compact = false }: { compact?: boolean }) {
  return (
    <span className={compact ? 'brand-lockup brand-lockup--compact' : 'brand-lockup'}>
      <BrandMark className="brand-lockup__mark" />
      <span className="brand-lockup__text">
        <strong>NaaB Smurf</strong>
        <span>DOTA 2 DRAFT LAB</span>
      </span>
    </span>
  );
}
