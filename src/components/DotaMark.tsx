import { useId } from 'react';

/**
 * The Dota 2 mark.
 *
 * The vector path is a CC0-1.0 tracing of the official Dota 2 emblem shape
 * (ragged red tile with the three lane cutouts), sourced from Simple Icons,
 * which publishes brand glyphs under CC0-1.0:
 * https://github.com/simple-icons/simple-icons/blob/develop/icons/dota2.svg
 *
 * "Dota 2" and the Dota 2 logo are trademarks of Valve Corporation. This
 * project uses the mark for identification in an unofficial, non-commercial
 * fan project and does not claim endorsement. It is not a Valve-issued asset;
 * if formally licensed artwork is required, replace only this path with the
 * licensed file. The NaaB Smurf crest remains the site brand mark elsewhere.
 */
import { DOTA_LOGO_PATH } from './dotaLogo';

export function DotaMark({ className }: { className?: string }) {
  const id = useId().replace(/:/g, '');
  const red = `dota-red-${id}`;
  const gold = `dota-gold-${id}`;
  const shine = `dota-shine-${id}`;
  const sweep = `dota-sweep-${id}`;
  const clip = `dota-clip-${id}`;

  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      role="img"
      aria-label="Dota 2"
      focusable="false"
      data-mark="dota2"
    >
      <title>Dota 2</title>
      <defs>
        <linearGradient id={red} x1="2.6" y1="1.2" x2="21.4" y2="22.8" gradientUnits="userSpaceOnUse">
          <stop stopColor="#d94b3e" />
          <stop offset="0.26" stopColor="#c92f2c" />
          <stop offset="0.6" stopColor="#b1242a" />
          <stop offset="0.84" stopColor="#8c1723" />
          <stop offset="1" stopColor="#5c0d17" />
        </linearGradient>
        <linearGradient id={gold} x1="2" y1="1" x2="22" y2="23" gradientUnits="userSpaceOnUse">
          <stop stopColor="#ffe8b8" />
          <stop offset="0.38" stopColor="#e5b574" />
          <stop offset="0.72" stopColor="#b77b3e" />
          <stop offset="1" stopColor="#815026" />
        </linearGradient>
        <linearGradient id={shine} x1="1.5" y1="1.5" x2="17" y2="22" gradientUnits="userSpaceOnUse">
          <stop stopColor="#fff7ea" stopOpacity="0.32" />
          <stop offset="0.32" stopColor="#fff7ea" stopOpacity="0.06" />
          <stop offset="0.6" stopColor="#05070a" stopOpacity="0.16" />
          <stop offset="1" stopColor="#05070a" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={sweep} x1="0" y1="0" x2="1" y2="0">
          <stop stopColor="#fff7ea" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff7ea" stopOpacity="0.7" />
          <stop offset="1" stopColor="#fff7ea" stopOpacity="0" />
        </linearGradient>
        <clipPath id={clip}>
          <path d={DOTA_LOGO_PATH} />
        </clipPath>
      </defs>

      <path d={DOTA_LOGO_PATH} fill={`url(#${red})`} />
      <path
        d={DOTA_LOGO_PATH}
        fill="none"
        stroke={`url(#${gold})`}
        strokeWidth="0.09"
        strokeOpacity="0.86"
      />
      <g clipPath={`url(#${clip})`}>
        <rect width="24" height="24" fill={`url(#${shine})`} opacity="0.5" />
        <rect
          className="dota-mark__shine"
          x="-8"
          y="0"
          width="7"
          height="24"
          fill={`url(#${sweep})`}
          opacity="0.55"
        />
      </g>
    </svg>
  );
}
