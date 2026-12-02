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
    name: 'Fresh Market (new)',
    mood: 'Leafy green and sunny yellow on clean white, like a busy, trusted local store.',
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
    },
    fonts: { display: 'bricolage', sans: 'jakarta' },
  },
  {
    id: 'navy-market',
    name: 'Navy Market',
    mood: 'Trustworthy navy and cobalt blue with a pink spark.',
    colors: {
      canvas: '#FFFFFF',
      ink: '#0F1B2D',
      brand: '#1D5FD1',
      action: '#1450B8',
      accent: '#C0185C',
      link: '#1450B8',
      mama: '#FDEEF4',
      mini: '#EEF4FF',
      sun: '#FFC83D',
    },
    fonts: { display: 'bricolage', sans: 'jakarta' },
  },
  {
    id: 'rose-mint',
    name: 'Rose & Mint (old)',
    mood: 'The previous brand look, for comparison.',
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
    },
    fonts: { display: 'playfair', sans: 'poppins' },
  },
  {
    id: 'blush-sage',
    name: 'Blush & Sage',
    mood: 'Soft, calm and grown-up: dusty pink with garden green.',
    colors: {
      canvas: '#FBF7F4',
      ink: '#2F2A2C',
      brand: '#C9828A',
      action: '#A04E5C',
      accent: '#8E4351',
      link: '#45644F',
      mama: '#F6E8E8',
      mini: '#E7EFE8',
      sun: '#E8B967',
    },
    fonts: { display: 'cormorant', sans: 'manrope' },
  },
  {
    id: 'peach-cocoa',
    name: 'Peach & Cocoa',
    mood: 'Warm and cosy, like chai on a winter afternoon.',
    colors: {
      canvas: '#FFF8F2',
      ink: '#3A2A22',
      brand: '#F4A47C',
      action: '#B4532F',
      accent: '#9C4626',
      link: '#7A5230',
      mama: '#FDEBDD',
      mini: '#EEF3E6',
      sun: '#F6C36A',
    },
    fonts: { display: 'fraunces', sans: 'dm-sans' },
  },
  {
    id: 'lavender',
    name: 'Lavender Dream',
    mood: 'Gentle and dreamy, a little magical for little ones.',
    colors: {
      canvas: '#F9F7FC',
      ink: '#2B2640',
      brand: '#B79CE0',
      action: '#6E4FB0',
      accent: '#5B3E99',
      link: '#3F62A0',
      mama: '#F3ECFA',
      mini: '#E8F1FA',
      sun: '#F5C96B',
    },
    fonts: { display: 'dm-serif', sans: 'nunito-sans' },
  },
  {
    id: 'ocean',
    name: 'Ocean Calm',
    mood: 'Fresh, clean and trustworthy: soft teal with coral notes.',
    colors: {
      canvas: '#F5F9FA',
      ink: '#1E2B32',
      brand: '#5FB3B3',
      action: '#1F6F78',
      accent: '#B4483F',
      link: '#1F6F78',
      mama: '#FCEDEA',
      mini: '#E3F1F1',
      sun: '#F2C14E',
    },
    fonts: { display: 'playfair', sans: 'dm-sans' },
  },
  {
    id: 'sunshine',
    name: 'Sunshine Playful',
    mood: 'Bright and cheerful, made for toys and kids.',
    colors: {
      canvas: '#FFFBF0',
      ink: '#2D2A26',
      brand: '#FF8A5B',
      action: '#C9442A',
      accent: '#A83A24',
      link: '#2A7A6F',
      mama: '#FFE9E0',
      mini: '#E5F6F3',
      sun: '#FFC93C',
    },
    fonts: { display: 'baloo', sans: 'nunito-sans' },
  },
  {
    id: 'ivory-gold',
    name: 'Ivory & Gold',
    mood: 'Premium and timeless: black buttons, warm gold details.',
    colors: {
      canvas: '#FAF7F0',
      ink: '#1F1B16',
      brand: '#C9A227',
      action: '#2E2A24',
      accent: '#8A6D1A',
      link: '#7A5C12',
      mama: '#F5EEE4',
      mini: '#EFEDE3',
      sun: '#D9B44A',
    },
    fonts: { display: 'cormorant', sans: 'manrope' },
  },
  {
    id: 'forest',
    name: 'Forest & Cream',
    mood: 'Natural and earthy, for a gentle, organic feel.',
    colors: {
      canvas: '#F7F5EE',
      ink: '#22291F',
      brand: '#7FA37A',
      action: '#3E6B48',
      accent: '#9A4B32',
      link: '#3E6B48',
      mama: '#F6E7E1',
      mini: '#E6EFE2',
      sun: '#E3B85A',
    },
    fonts: { display: 'fraunces', sans: 'manrope' },
  },
  {
    id: 'cotton-candy',
    name: 'Cotton Candy',
    mood: 'Sweet pink and baby blue, soft and joyful.',
    colors: {
      canvas: '#FFF7FA',
      ink: '#3A2B36',
      brand: '#F49AC1',
      action: '#C23670',
      accent: '#A62E60',
      link: '#2F6FA8',
      mama: '#FDE8F1',
      mini: '#E6F3FB',
      sun: '#FFD36B',
    },
    fonts: { display: 'fredoka', sans: 'poppins' },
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
    '--color-brand-deep': `color-mix(in srgb, ${colors.action} 45%, black)`,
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
