/* eslint-disable no-restricted-syntax -- design-review palettes are raw colours by nature; the live theme stays in design tokens. */
/**
 * Colour and font combinations for the theme preview panel (design review only). Each theme sets a
 * few base colours; borders, muted text and hover shades are mixed from them, so every combination
 * stays consistent. Button colours keep white text at 4.5:1 or better.
 */

export type ThemeColors = {
  /** Page background. */
  canvas: string;
  /** Main text. */
  ink: string;
  /** Brand colour: highlights, italic accents, decorations. */
  brand: string;
  /** Buttons (white text on it). */
  action: string;
  /** Strong accent text, such as sale prices. */
  accent: string;
  /** Links and small success marks. */
  link: string;
  /** Soft tint behind "Mama" sections. */
  mama: string;
  /** Soft tint behind "Mini" sections. */
  mini: string;
  /** A warm highlight (stars, marker sweep, sun accents). */
  sun: string;
  /** Dark full-bleed bands: hero gradient, footer, ordering steps. White text on it. */
  deep?: string;
};

export type ThemeFonts = { display: string; sans: string };

export type Theme = {
  id: string;
  name: string;
  mood: string;
  colors: ThemeColors;
  fonts: ThemeFonts;
};

/** Heading fonts on offer: CSS variable set by next/font in app/layout.tsx. */
export const DISPLAY_FONTS = [
  { id: 'bricolage', label: 'Bricolage Grotesque', variable: '--font-bricolage' },
  { id: 'poppins-bold', label: 'Poppins (bold)', variable: '--font-poppins' },
  { id: 'playfair', label: 'Playfair Display', variable: '--font-playfair' },
  { id: 'fraunces', label: 'Fraunces', variable: '--font-fraunces' },
  { id: 'cormorant', label: 'Cormorant Garamond', variable: '--font-cormorant' },
  { id: 'dm-serif', label: 'DM Serif Display', variable: '--font-dm-serif' },
  { id: 'baloo', label: 'Baloo 2 (playful)', variable: '--font-baloo' },
  { id: 'fredoka', label: 'Fredoka (rounded)', variable: '--font-fredoka' },
] as const;

/** Body fonts on offer. */
export const SANS_FONTS = [
  { id: 'jakarta', label: 'Plus Jakarta Sans', variable: '--font-jakarta' },
  { id: 'poppins', label: 'Poppins', variable: '--font-poppins' },
  { id: 'dm-sans', label: 'DM Sans', variable: '--font-dm-sans' },
  { id: 'nunito-sans', label: 'Nunito Sans', variable: '--font-nunito-sans' },
  { id: 'manrope', label: 'Manrope', variable: '--font-manrope' },
] as const;

export const THEMES: Theme[] = [
  {
    id: 'current',
    name: 'Raspberry Sunshine (default)',
    mood: 'Warm raspberry for care and trust, sunny yellow for offers, deep plum bands. Grown-up, joyful, made for mothers.',
    colors: {
      canvas: '#FFFFFF',
      ink: '#101828',
      brand: '#E0457B',
      action: '#C2185B',
      accent: '#A3134C',
      link: '#A3134C',
      mama: '#FFF0F5',
      mini: '#EAF7EE',
      sun: '#FFC83D',
      deep: '#3A0B2B',
    },
    fonts: { display: 'bricolage', sans: 'jakarta' },
  },
  {
    id: 'coral-teal',
    name: 'Coral & Teal',
    mood: 'Playful coral with a calm, clean teal: fresh, healthy and gentle on tired eyes.',
    colors: {
      canvas: '#FFFCF9',
      ink: '#13232B',
      brand: '#FF6B5B',
      action: '#0F766E',
      accent: '#B4372B',
      link: '#0F766E',
      mama: '#FFF0EC',
      mini: '#E3F5F2',
      sun: '#FFC83D',
      deep: '#0B3B38',
    },
    fonts: { display: 'bricolage', sans: 'jakarta' },
  },
  {
    id: 'navy-blush',
    name: 'Navy & Blush',
    mood: 'Dependable navy with soft blush pink: the trust of a big store with a mother’s warmth.',
    colors: {
      canvas: '#FFFFFF',
      ink: '#0F172A',
      brand: '#EC6A9C',
      action: '#1E3A8A',
      accent: '#BE185D',
      link: '#1D4ED8',
      mama: '#FDF2F8',
      mini: '#EEF4FF',
      sun: '#FFC83D',
      deep: '#0F1F4D',
    },
    fonts: { display: 'bricolage', sans: 'dm-sans' },
  },
  {
    id: 'lavender-mint',
    name: 'Lavender & Mint',
    mood: 'Soothing lavender and fresh mint: calm bedtime feelings, soft and modern.',
    colors: {
      canvas: '#FFFFFF',
      ink: '#1E1B2E',
      brand: '#9B7BF2',
      action: '#6D28D9',
      accent: '#9D174D',
      link: '#6D28D9',
      mama: '#F5F0FF',
      mini: '#E9F8F1',
      sun: '#FCD34D',
      deep: '#2A1458',
    },
    fonts: { display: 'baloo', sans: 'nunito-sans' },
  },
  {
    id: 'peach-cocoa',
    name: 'Peach & Cocoa',
    mood: 'Earthy peach and cocoa on warm cream: natural, premium and boutique.',
    colors: {
      canvas: '#FFFBF7',
      ink: '#2B1D16',
      brand: '#F08A5D',
      action: '#9A3412',
      accent: '#9A3412',
      link: '#7C2D12',
      mama: '#FFF1E8',
      mini: '#F1F6EC',
      sun: '#FBBF24',
      deep: '#3B2418',
    },
    fonts: { display: 'fraunces', sans: 'manrope' },
  },
  {
    id: 'fresh-market',
    name: 'Fresh Market',
    mood: 'Leafy green and yellow, like a busy grocery marketplace.',
    colors: {
      canvas: '#FFFFFF',
      ink: '#101828',
      brand: '#18943A',
      action: '#0C7A32',
      accent: '#C4153A',
      link: '#0C7A32',
      mama: '#FFEEF2',
      mini: '#EAF7EE',
      sun: '#FFC83D',
      deep: '#053B1B',
    },
    fonts: { display: 'bricolage', sans: 'jakarta' },
  },
  {
    id: 'rose-mint',
    name: 'Rose & Mint (first brand guide)',
    mood: 'The original look, for comparison.',
    colors: {
      canvas: '#FFF9F4',
      ink: '#3B2A35',
      brand: '#E8758A',
      action: '#C24E66',
      accent: '#A63F57',
      link: '#2F6F5E',
      mama: '#FDEEF0',
      mini: '#E8F6F1',
      sun: '#F8B84E',
      deep: '#3B2A35',
    },
    fonts: { display: 'playfair', sans: 'poppins' },
  },
];

const fontVar = (list: ReadonlyArray<{ id: string; variable: string }>, id: string) =>
  list.find((font) => font.id === id)?.variable ?? list[0]!.variable;

/** CSS custom properties that re-theme the storefront (set on <html>). */
export function themeVariables(colors: ThemeColors, fonts: ThemeFonts): Record<string, string> {
  const mix = (color: string, amount: number, base = colors.canvas) =>
    `color-mix(in srgb, ${color} ${amount}%, ${base})`;
  return {
    '--color-canvas': colors.canvas,
    '--color-surface': mix('#ffffff', 70),
    '--color-surface-muted': mix(colors.ink, 5),
    '--color-ink': colors.ink,
    '--color-ink-muted': mix(colors.ink, 74),
    '--color-ink-subtle': mix(colors.ink, 58),
    '--color-inverse': colors.canvas,
    '--color-line': mix(colors.ink, 11),
    '--color-line-strong': mix(colors.ink, 22),
    '--color-brand': colors.brand,
    '--color-brand-sun': colors.sun,
    '--color-action': colors.action,
    '--color-action-hover': `color-mix(in srgb, ${colors.action} 85%, black)`,
    '--color-action-ink': '#ffffff',
    '--color-accent': colors.accent,
    '--color-link': colors.link,
    '--color-link-hover': `color-mix(in srgb, ${colors.link} 80%, black)`,
    '--color-mama': colors.mama,
    '--color-mini': colors.mini,
    '--color-deal': mix(colors.sun, 18),
    '--color-focus': colors.ink,
    // Dark green bands (hero, ordering steps) follow the theme: a deep shade of its button colour.
    '--color-brand-deep': colors.deep ?? `color-mix(in srgb, ${colors.action} 45%, black)`,
    // The soft glow in the hero gradient.
    '--color-brand-mint': mix(colors.brand, 60, '#ffffff'),
    '--color-sky': mix(colors.link, 7),
    '--font-display': `var(${fontVar(DISPLAY_FONTS, fonts.display)}), system-ui, sans-serif`,
    '--font-sans': `var(${fontVar(SANS_FONTS, fonts.sans)}), system-ui, sans-serif`,
  };
}

/** WCAG contrast ratio between two #rrggbb colours. */
export function contrast(a: string, b: string): number {
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [
      number,
      number,
      number,
    ];
    const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  };
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m) as [number, number];
  return (x + 0.05) / (y + 0.05);
}
