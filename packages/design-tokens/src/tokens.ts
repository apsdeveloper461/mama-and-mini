/**
 * Mama & Mini design tokens — the single source of truth for colour, type, radius, elevation and motion.
 *
 * Brand hexes come from the Brand Guide. Accessible "working shades" (rose-600/700, mint-700, danger-700)
 * exist because the brand rose and mint fail WCAG AA for normal-size text (see docs/PLAN.md §2.3).
 * App code must use the semantic tokens, never primitives or raw hex values.
 */

export const brand = {
  rosePink: '#EF5675',
  freshMint: '#63C5AE',
  sunnyYellow: '#F8B84E',
  plumGrey: '#3B2A35',
  cream: '#FFF9F4',
  blushTint: '#FFE9EE',
  mintTint: '#E6F6F1',
} as const;

export const palette = {
  white: '#FFFFFF',
  cream: brand.cream,
  'rose-50': brand.blushTint,
  'rose-100': '#FDD5DE',
  'rose-300': '#F68BA1',
  'rose-500': brand.rosePink,
  'rose-600': '#D03456',
  'rose-700': '#B92A4B',
  'rose-800': '#A02441',
  'mint-50': brand.mintTint,
  'mint-100': '#C7EBE1',
  'mint-500': brand.freshMint,
  'mint-700': '#1F7A66',
  'mint-800': '#17604F',
  'sun-50': '#FEF3DC',
  'sun-500': brand.sunnyYellow,
  'sun-800': '#8A5A00',
  'plum-50': '#F7F1EE',
  'plum-100': '#F0E2DA',
  'plum-200': '#D9C4BB',
  'plum-300': '#EADFD8',
  'plum-500': '#8C7A84',
  'plum-600': '#6E5A66',
  'plum-900': brand.plumGrey,
  'danger-50': '#FDECEA',
  'danger-700': '#B42318',
  'info-50': '#F3EEF1',
} as const;

export type PaletteKey = keyof typeof palette;

/** Semantic colour tokens → Tailwind classes such as `bg-canvas`, `text-ink`, `border-line`. */
export const semanticColors = {
  canvas: 'cream',
  surface: 'white',
  'surface-muted': 'plum-50',
  mama: 'rose-50',
  mini: 'mint-50',
  deal: 'sun-50',
  ink: 'plum-900',
  'ink-muted': 'plum-600',
  /** Non-text only (icons, decorative marks): ~4:1 on white is below the 4.5:1 text minimum. */
  'ink-subtle': 'plum-500',
  inverse: 'cream',
  action: 'rose-600',
  'action-hover': 'rose-700',
  'action-pressed': 'rose-800',
  'action-ink': 'white',
  brand: 'rose-500',
  'brand-mint': 'mint-500',
  'brand-sun': 'sun-500',
  accent: 'rose-700',
  link: 'mint-700',
  'link-hover': 'mint-800',
  line: 'plum-100',
  'line-strong': 'plum-200',
  'line-input': 'plum-500',
  focus: 'plum-900',
  success: 'mint-700',
  'success-bg': 'mint-50',
  warning: 'sun-800',
  'warning-bg': 'sun-50',
  danger: 'danger-700',
  'danger-bg': 'danger-50',
  info: 'plum-900',
  'info-bg': 'info-50',
  'disabled-bg': 'plum-300',
  'disabled-ink': 'plum-500',
} as const satisfies Record<string, PaletteKey>;

export type SemanticColor = keyof typeof semanticColors;

export function resolveColor(token: SemanticColor): string {
  return palette[semanticColors[token]];
}

export const fonts = {
  display: 'var(--font-playfair), "Playfair Display", Georgia, "Times New Roman", serif',
  kids: 'var(--font-fredoka), Fredoka, "Trebuchet MS", system-ui, sans-serif',
  sans: 'var(--font-poppins), Poppins, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
} as const;

/** Fluid type scale: [size, line-height]. Display sizes use Playfair; everything else Poppins. */
export const typeScale = {
  display: ['clamp(2.125rem, 1.6rem + 2.6vw, 3.75rem)', '1.1'],
  h1: ['clamp(1.75rem, 1.4rem + 1.75vw, 2.75rem)', '1.15'],
  h2: ['clamp(1.5rem, 1.25rem + 1.25vw, 2.125rem)', '1.2'],
  h3: ['clamp(1.125rem, 1.05rem + 0.4vw, 1.25rem)', '1.3'],
  body: ['1rem', '1.6'],
  small: ['0.875rem', '1.5'],
  meta: ['0.8125rem', '1.45'],
  caption: ['0.75rem', '1.4'],
  price: ['1.25rem', '1.2'],
  'price-lg': ['1.5rem', '1.2'],
} as const;

export const radii = {
  sm: '8px',
  md: '12px',
  lg: '16px',
  xl: '24px',
} as const;

export const shadows = {
  e1: '0 1px 2px rgb(59 42 53 / 0.06)',
  e2: '0 4px 16px rgb(59 42 53 / 0.08)',
  e3: '0 12px 32px rgb(59 42 53 / 0.12)',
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
  { fg: 'ink', bg: 'surface', min: 4.5, use: 'text on cards' },
  { fg: 'ink', bg: 'mama', min: 4.5, use: 'text on blush bands' },
  { fg: 'ink', bg: 'mini', min: 4.5, use: 'text on mint bands' },
  { fg: 'ink', bg: 'deal', min: 4.5, use: 'text on deal bands' },
  { fg: 'ink', bg: 'brand-sun', min: 4.5, use: 'sale / bestseller badges' },
  { fg: 'ink-muted', bg: 'canvas', min: 4.5, use: 'secondary text' },
  { fg: 'ink-muted', bg: 'surface', min: 4.5, use: 'secondary text on cards' },
  { fg: 'action-ink', bg: 'action', min: 4.5, use: 'primary button label' },
  { fg: 'action-ink', bg: 'action-hover', min: 4.5, use: 'primary button hover' },
  { fg: 'accent', bg: 'canvas', min: 4.5, use: 'rose text, sale prices' },
  { fg: 'accent', bg: 'mama', min: 4.5, use: 'rose text on blush' },
  { fg: 'link', bg: 'canvas', min: 4.5, use: 'links' },
  { fg: 'link', bg: 'mini', min: 4.5, use: 'links on mint bands' },
  { fg: 'success', bg: 'success-bg', min: 4.5, use: 'success messages' },
  { fg: 'warning', bg: 'warning-bg', min: 4.5, use: 'warning messages' },
  { fg: 'danger', bg: 'canvas', min: 4.5, use: 'field errors' },
  { fg: 'danger', bg: 'danger-bg', min: 4.5, use: 'error banners' },
  { fg: 'info', bg: 'info-bg', min: 4.5, use: 'info banners' },
  { fg: 'inverse', bg: 'ink', min: 4.5, use: 'footer text' },
  { fg: 'brand', bg: 'canvas', min: 3, use: 'display headings ≥24px only' },
  { fg: 'ink-subtle', bg: 'surface', min: 3, use: 'icons and other non-text only — never text' },
  { fg: 'line-input', bg: 'surface', min: 3, use: 'form control borders' },
  { fg: 'line-input', bg: 'canvas', min: 3, use: 'form control borders on cream' },
  { fg: 'focus', bg: 'canvas', min: 3, use: 'focus ring' },
  { fg: 'action', bg: 'mama', min: 3, use: 'primary button edge on blush' },
];
