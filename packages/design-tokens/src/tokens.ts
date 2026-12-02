/**
 * Mama & Mini design tokens — the single source of truth for colour, type, radius, elevation and motion.
 *
 * "Fresh market" theme: a leafy green for actions and brand moments, sunny yellow for the things
 * shoppers should notice (offers, the hero's call to action), navy ink on clean white, and soft
 * tints (blush, mint, butter, sky) for section bands. App code must use the semantic tokens, never
 * primitives or raw hex values.
 */

export const brand = {
  leafGreen: '#0C7A32',
  freshGreen: '#18943A',
  deepGreen: '#053B1B',
  lime: '#9BCB3C',
  sunnyYellow: '#FFC83D',
  navy: '#101828',
  blush: '#FFEEF2',
} as const;

export const palette = {
  white: '#FFFFFF',
  'gray-50': '#F3F5F7',
  'gray-100': '#E7EAEE',
  'gray-200': '#D0D5DD',
  'gray-300': '#DDE1E6',
  'gray-500': '#667085',
  'gray-600': '#475467',
  'gray-900': brand.navy,
  'green-50': '#EAF7EE',
  'green-100': '#CDEDD7',
  'green-600': brand.freshGreen,
  'green-700': brand.leafGreen,
  'green-800': '#08632A',
  'green-900': '#064E22',
  'green-950': brand.deepGreen,
  'lime-400': brand.lime,
  'sun-50': '#FFF8E1',
  'sun-400': brand.sunnyYellow,
  'sun-800': '#7A5200',
  'rose-50': brand.blush,
  'rose-100': '#FFD6DF',
  'rose-700': '#C4153A',
  'sky-50': '#EEF4FF',
  'danger-50': '#FEF0EE',
  'danger-700': '#B42318',
} as const;

export type PaletteKey = keyof typeof palette;

/** Semantic colour tokens → Tailwind classes such as `bg-canvas`, `text-ink`, `border-line`. */
export const semanticColors = {
  canvas: 'white',
  surface: 'white',
  'surface-muted': 'gray-50',
  mama: 'rose-50',
  mini: 'green-50',
  deal: 'sun-50',
  /** Cool band for offers and info panels. */
  sky: 'sky-50',
  ink: 'gray-900',
  'ink-muted': 'gray-600',
  /** Non-text only (icons, decorative marks). */
  'ink-subtle': 'gray-500',
  inverse: 'white',
  action: 'green-700',
  'action-hover': 'green-800',
  'action-pressed': 'green-900',
  'action-ink': 'white',
  brand: 'green-600',
  /** The dark end of the hero gradient and other full-bleed green bands. */
  'brand-deep': 'green-950',
  'brand-mint': 'lime-400',
  'brand-sun': 'sun-400',
  accent: 'rose-700',
  link: 'green-700',
  'link-hover': 'green-900',
  line: 'gray-100',
  'line-strong': 'gray-200',
  'line-input': 'gray-500',
  focus: 'gray-900',
  success: 'green-700',
  'success-bg': 'green-50',
  warning: 'sun-800',
  'warning-bg': 'sun-50',
  danger: 'danger-700',
  'danger-bg': 'danger-50',
  info: 'gray-900',
  'info-bg': 'sky-50',
  'disabled-bg': 'gray-300',
  'disabled-ink': 'gray-600',
} as const satisfies Record<string, PaletteKey>;

export type SemanticColor = keyof typeof semanticColors;

export function resolveColor(token: SemanticColor): string {
  return palette[semanticColors[token]];
}

export const fonts = {
  display:
    'var(--font-bricolage), "Bricolage Grotesque", var(--font-jakarta), system-ui, -apple-system, "Segoe UI", sans-serif',
  /** Kept as a name for playful touches; it shares the display face. */
  kids: 'var(--font-bricolage), "Bricolage Grotesque", system-ui, sans-serif',
  sans: 'var(--font-jakarta), "Plus Jakarta Sans", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
} as const;

/** Fluid type scale: [size, line-height]. Headings use Bricolage Grotesque; everything else Plus Jakarta Sans. */
export const typeScale = {
  display: ['clamp(2.25rem, 1.6rem + 3vw, 4rem)', '1.05'],
  h1: ['clamp(1.875rem, 1.4rem + 2vw, 3rem)', '1.1'],
  h2: ['clamp(1.625rem, 1.25rem + 1.5vw, 2.5rem)', '1.12'],
  h3: ['clamp(1.125rem, 1.05rem + 0.4vw, 1.25rem)', '1.3'],
  body: ['1rem', '1.6'],
  small: ['0.875rem', '1.5'],
  meta: ['0.8125rem', '1.45'],
  caption: ['0.75rem', '1.4'],
  price: ['1.25rem', '1.2'],
  'price-lg': ['1.5rem', '1.2'],
} as const;

export const radii = {
  sm: '10px',
  md: '14px',
  lg: '20px',
  xl: '28px',
} as const;

export const shadows = {
  e1: '0 1px 2px rgb(16 24 40 / 0.06)',
  e2: '0 6px 20px rgb(16 24 40 / 0.08)',
  e3: '0 16px 40px rgb(16 24 40 / 0.14)',
} as const;

export const motion = {
  durationMicro: '140ms',
  durationSmall: '220ms',
  durationMedium: '320ms',
  durationLarge: '560ms',
  easeEnter: 'cubic-bezier(0.16, 1, 0.3, 1)',
  easeExit: 'cubic-bezier(0.7, 0, 0.84, 0)',
} as const;

/**
 * Foreground/background pairs that ship in the UI. The contrast test fails the build if any pair
 * drops below its WCAG AA minimum (4.5 normal text, 3 large text / UI boundaries).
 */
export const contrastPairs: ReadonlyArray<{
  fg: SemanticColor;
  bg: SemanticColor;
  min: 3 | 4.5;
  use: string;
}> = [
  { fg: 'ink', bg: 'canvas', min: 4.5, use: 'body text' },
  { fg: 'ink', bg: 'surface-muted', min: 4.5, use: 'text on grey panels' },
  { fg: 'ink', bg: 'mama', min: 4.5, use: 'text on blush bands' },
  { fg: 'ink', bg: 'mini', min: 4.5, use: 'text on mint bands' },
  { fg: 'ink', bg: 'deal', min: 4.5, use: 'text on deal bands' },
  { fg: 'ink', bg: 'sky', min: 4.5, use: 'text on sky bands' },
  { fg: 'ink', bg: 'brand-sun', min: 4.5, use: 'yellow buttons and badges' },
  { fg: 'ink-muted', bg: 'canvas', min: 4.5, use: 'secondary text' },
  { fg: 'ink-muted', bg: 'surface-muted', min: 4.5, use: 'secondary text on grey panels' },
  { fg: 'ink-muted', bg: 'deal', min: 4.5, use: 'secondary text on deal bands' },
  { fg: 'action-ink', bg: 'action', min: 4.5, use: 'primary button label' },
  { fg: 'action-ink', bg: 'action-hover', min: 4.5, use: 'primary button hover' },
  { fg: 'inverse', bg: 'brand-deep', min: 4.5, use: 'text on the green hero' },
  { fg: 'brand-sun', bg: 'brand-deep', min: 4.5, use: 'highlighted hero words' },
  { fg: 'accent', bg: 'canvas', min: 4.5, use: 'sale prices' },
  { fg: 'accent', bg: 'mama', min: 4.5, use: 'rose text on blush' },
  { fg: 'link', bg: 'canvas', min: 4.5, use: 'links' },
  { fg: 'link', bg: 'mini', min: 4.5, use: 'links on mint bands' },
  { fg: 'success', bg: 'success-bg', min: 4.5, use: 'success messages and savings badges' },
  { fg: 'warning', bg: 'warning-bg', min: 4.5, use: 'warning messages' },
  { fg: 'danger', bg: 'canvas', min: 4.5, use: 'field errors' },
  { fg: 'danger', bg: 'danger-bg', min: 4.5, use: 'error banners' },
  { fg: 'info', bg: 'info-bg', min: 4.5, use: 'info banners' },
  { fg: 'inverse', bg: 'ink', min: 4.5, use: 'footer text' },
  { fg: 'disabled-ink', bg: 'disabled-bg', min: 4.5, use: 'disabled button labels' },
  { fg: 'brand', bg: 'canvas', min: 3, use: 'large headings and icons only' },
  { fg: 'ink-subtle', bg: 'surface', min: 3, use: 'icons and other non-text only — never text' },
  { fg: 'line-input', bg: 'surface', min: 3, use: 'form control borders' },
  { fg: 'line-input', bg: 'surface-muted', min: 3, use: 'form control borders on grey panels' },
  { fg: 'focus', bg: 'canvas', min: 3, use: 'focus ring' },
  { fg: 'action', bg: 'mama', min: 3, use: 'primary button edge on blush' },
];
