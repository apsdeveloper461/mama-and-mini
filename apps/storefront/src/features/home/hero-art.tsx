import { resolveColor } from '@mm/design-tokens';

/**
 * Illustrated stand-in for the hero photograph (real mom-and-kid lifestyle photography is the brand
 * goal). Abstract "mama + mini" forms, a dupatta curve and a joy sparkle — decorative only.
 */
export function HeroArt({ className }: { className?: string }) {
  const rose = resolveColor('brand');
  const mint = resolveColor('brand-mint');
  const sun = resolveColor('brand-sun');
  const blush = resolveColor('mama');
  const mintTint = resolveColor('mini');
  const line = resolveColor('line-strong');

  return (
    <svg
      viewBox="0 0 600 640"
      preserveAspectRatio="xMidYMid slice"
      className={className}
      aria-hidden
      focusable="false"
    >
      <rect width="600" height="640" rx="32" fill={blush} />
      <circle cx="470" cy="120" r="150" fill={mintTint} />
      <circle cx="120" cy="560" r="170" fill={resolveColor('canvas')} opacity="0.7" />

      {/* Mama: a tall rounded form with a head */}
      <circle cx="250" cy="215" r="62" fill={rose} />
      <path d="M150 560c0-150 40-258 100-258s110 108 110 258Z" fill={rose} />

      {/* Mini: a small mint form held close */}
      <circle cx="355" cy="318" r="42" fill={mint} />
      <path d="M300 520c0-95 22-160 55-160s60 65 60 160Z" fill={mint} />

      {/* Dupatta: a soft scarf wrapping both */}
      <path
        d="M175 330c70 40 170 50 260 20-10 60-60 130-150 150-60 14-110 0-140-20 40-10 70-40 80-80-20 0-40-20-50-70Z"
        fill={resolveColor('surface')}
        opacity="0.92"
      />
      <path
        d="M178 336c76 38 168 46 252 18"
        fill="none"
        stroke={rose}
        strokeWidth="6"
        strokeLinecap="round"
        opacity="0.35"
      />

      {/* Joy sparkle above Mini */}
      <path
        d="M402 200c4 30 18 46 46 52-28 6-42 22-46 52-4-30-18-46-46-52 28-6 42-22 46-52Z"
        fill={sun}
      />

      {/* Doodles */}
      <g fill="none" stroke={line} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <path d="M86 120c0-16 22-20 26-4 4-16 26-12 26 4 0 18-26 30-26 30s-26-12-26-30Z" />
        <path d="m520 470 7 15 16 2-12 11 3 16-14-8-14 8 3-16-12-11 16-2Z" />
        <path d="M70 330h30M85 315v30" />
        <circle cx="520" cy="560" r="10" />
      </g>
    </svg>
  );
}
