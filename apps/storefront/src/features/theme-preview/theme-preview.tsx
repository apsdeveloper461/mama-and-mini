'use client';
/* eslint-disable no-restricted-syntax -- design-review palettes are raw colours by nature; the live theme stays in design tokens. */

import { cn, notify } from '@mm/ui';
import { Check, Copy, Palette, RotateCcw, X } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  DISPLAY_FONTS,
  SANS_FONTS,
  THEMES,
  contrast,
  themeVariables,
  type ThemeColors,
  type ThemeFonts,
} from './themes';

const STORAGE_KEY = 'mm-theme-preview';
const HIDE_PREVIEW_ON = [
  '/c/',
  '/collections/',
  '/age/',
  '/search',
  '/p/',
  '/cart',
  '/checkout',
  '/order/',
  '/account',
];

type Choice = { id: string; colors: ThemeColors; fonts: ThemeFonts };

const CURRENT = THEMES[0]!;

const COLOR_FIELDS: Array<{ key: keyof ThemeColors; label: string }> = [
  { key: 'canvas', label: 'Background' },
  { key: 'ink', label: 'Text' },
  { key: 'brand', label: 'Brand' },
  { key: 'action', label: 'Buttons' },
  { key: 'accent', label: 'Accent text' },
  { key: 'link', label: 'Links' },
  { key: 'mama', label: 'Mama tint' },
  { key: 'mini', label: 'Mini tint' },
  { key: 'sun', label: 'Highlight' },
];

function apply(choice: Choice | null) {
  const root = document.documentElement;
  const keys = Object.keys(themeVariables(CURRENT.colors, CURRENT.fonts));
  keys.forEach((key) => root.style.removeProperty(key));
  // "Current" is the real stylesheet: nothing to override.
  if (!choice || choice.id === 'current') return;
  for (const [key, value] of Object.entries(themeVariables(choice.colors, choice.fonts))) {
    root.style.setProperty(key, value);
  }
}

/**
 * Design review only (never on production): a floating panel to try the storefront in different
 * colour and font combinations, or build a custom one. The choice stays in this browser and can
 * be copied to send to the developer.
 */
export function ThemePreview() {
  const pathname = usePathname();
  return <ThemePreviewPanel key={pathname} pathname={pathname} />;
}

function ThemePreviewPanel({ pathname }: { pathname: string }) {
  const [open, setOpen] = useState(false);
  const hidden = HIDE_PREVIEW_ON.some((prefix) => pathname.startsWith(prefix));
  const [choice, setChoice] = useState<Choice>({
    id: CURRENT.id,
    colors: CURRENT.colors,
    fonts: CURRENT.fonts,
  });

  // Restore the last choice on this browser.
  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null') as Choice | null;
      if (saved?.colors && saved.fonts) {
        const timer = window.setTimeout(() => setChoice(saved), 0);
        return () => window.clearTimeout(timer);
      }
    } catch {
      // Nothing saved, or storage is unavailable.
    }
  }, []);

  useEffect(() => {
    apply(choice);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(choice));
    } catch {
      // Preview only for this visit.
    }
  }, [choice]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const custom = choice.id === 'custom';
  const pick = (id: string) => {
    const theme = THEMES.find((candidate) => candidate.id === id)!;
    setChoice({ id, colors: theme.colors, fonts: theme.fonts });
  };
  const editColor = (key: keyof ThemeColors, value: string) =>
    setChoice((current) => ({
      id: 'custom',
      fonts: current.fonts,
      colors: { ...current.colors, [key]: value },
    }));
  const editFont = (key: keyof ThemeFonts, value: string) =>
    setChoice((current) => ({
      id: 'custom',
      colors: current.colors,
      fonts: { ...current.fonts, [key]: value },
    }));

  const buttonContrast = contrast(choice.colors.action, '#ffffff');
  const textContrast = contrast(choice.colors.ink, choice.colors.canvas);
  const name = custom
    ? 'Custom'
    : (THEMES.find((theme) => theme.id === choice.id)?.name ?? 'Custom');

  const copy = async () => {
    const summary = JSON.stringify({ theme: name, ...choice }, null, 2);
    try {
      await navigator.clipboard.writeText(summary);
      notify.success('Copied. Send it to your developer.');
    } catch {
      notify.error('Could not copy. Take a screenshot of this panel instead.');
    }
  };

  return (
    <>
      {!hidden ? (
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls="theme-preview-panel"
          className="fixed right-4 bottom-[calc(max(1rem,env(safe-area-inset-bottom))+4.5rem)] z-50 inline-flex size-14 items-center justify-center rounded-full bg-ink text-inverse shadow-e3 transition-transform duration-200 hover:scale-105 active:scale-95"
        >
          <Palette aria-hidden className="size-6" />
          <span className="sr-only">{open ? 'Close' : 'Open'} theme preview</span>
        </button>
      ) : null}

      {open && !hidden ? (
        <aside
          id="theme-preview-panel"
          aria-label="Theme preview"
          className="fixed right-4 bottom-[calc(max(1rem,env(safe-area-inset-bottom))+9rem)] z-50 flex max-h-[calc(100dvh-11rem)] w-[min(24rem,calc(100vw-2rem))] animate-scale-in flex-col overflow-hidden rounded-xl border border-line bg-surface text-ink shadow-e3"
        >
          <header className="flex items-start justify-between gap-3 border-b border-line p-4">
            <div>
              <p className="font-display text-xl">Try a look</p>
              <p className="text-meta text-ink-muted">
                Preview only: changes stay on this device. Showing <strong>{name}</strong>.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="grid size-9 shrink-0 place-items-center rounded-full hover:bg-surface-muted"
            >
              <X aria-hidden className="size-4" />
              <span className="sr-only">Close</span>
            </button>
          </header>

          <div className="flex-1 overflow-y-auto p-4">
            <ul className="grid grid-cols-1 gap-2" aria-label="Combinations">
              {THEMES.map((theme) => {
                const active = choice.id === theme.id;
                return (
                  <li key={theme.id}>
                    <button
                      type="button"
                      onClick={() => pick(theme.id)}
                      aria-pressed={active}
                      className={cn(
                        'flex w-full items-center gap-3 rounded-lg border p-2.5 text-left transition-colors',
                        active
                          ? 'border-ink bg-surface-muted'
                          : 'border-line hover:border-line-strong',
                      )}
                    >
                      <span
                        aria-hidden
                        className="flex shrink-0 overflow-hidden rounded-md border border-line"
                      >
                        {(['canvas', 'brand', 'action', 'link', 'sun'] as const).map((key) => (
                          <span
                            key={key}
                            className="h-9 w-4"
                            style={{ background: theme.colors[key] }}
                          />
                        ))}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-small font-semibold">{theme.name}</span>
                        <span className="block truncate text-meta text-ink-muted">
                          {theme.mood}
                        </span>
                      </span>
                      {active ? <Check aria-hidden className="size-4 shrink-0" /> : null}
                    </button>
                  </li>
                );
              })}
            </ul>

            <details className="mt-4 rounded-lg border border-line p-3" open={custom}>
              <summary className="cursor-pointer text-small font-semibold">
                Custom colours and fonts
              </summary>
              <div className="mt-3 grid grid-cols-3 gap-3">
                {COLOR_FIELDS.map(({ key, label }) => (
                  <label key={key} className="flex flex-col gap-1 text-meta text-ink-muted">
                    {label}
                    <input
                      type="color"
                      value={choice.colors[key]}
                      onChange={(event) => editColor(key, event.target.value.toUpperCase())}
                      className="h-9 w-full cursor-pointer rounded-md border border-line bg-surface"
                    />
                  </label>
                ))}
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1 text-meta text-ink-muted">
                  Headings
                  <select
                    value={choice.fonts.display}
                    onChange={(event) => editFont('display', event.target.value)}
                    className="h-9 rounded-md border border-line bg-surface px-2 text-small text-ink"
                  >
                    {DISPLAY_FONTS.map((font) => (
                      <option key={font.id} value={font.id}>
                        {font.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-meta text-ink-muted">
                  Body text
                  <select
                    value={choice.fonts.sans}
                    onChange={(event) => editFont('sans', event.target.value)}
                    className="h-9 rounded-md border border-line bg-surface px-2 text-small text-ink"
                  >
                    {SANS_FONTS.map((font) => (
                      <option key={font.id} value={font.id}>
                        {font.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <ul className="mt-3 flex flex-col gap-1 text-meta">
                <li
                  className={buttonContrast >= 4.5 ? 'text-ink-muted' : 'font-semibold text-accent'}
                >
                  Button text contrast {buttonContrast.toFixed(1)}:1{' '}
                  {buttonContrast >= 4.5 ? '(easy to read)' : '(too low: darken the button colour)'}
                </li>
                <li className={textContrast >= 7 ? 'text-ink-muted' : 'font-semibold text-accent'}>
                  Text contrast {textContrast.toFixed(1)}:1{' '}
                  {textContrast >= 7
                    ? '(easy to read)'
                    : '(darken the text or lighten the background)'}
                </li>
              </ul>
            </details>
          </div>

          <footer className="flex gap-2 border-t border-line p-3">
            <button
              type="button"
              onClick={() => pick('current')}
              className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-full border border-line-strong text-small font-medium hover:border-ink"
            >
              <RotateCcw aria-hidden className="size-4" /> Reset
            </button>
            <button
              type="button"
              onClick={copy}
              className="inline-flex min-h-10 flex-[2] items-center justify-center gap-1.5 rounded-full bg-action text-small font-semibold text-action-ink hover:bg-action-hover"
            >
              <Copy aria-hidden className="size-4" /> Copy my choice
            </button>
          </footer>
        </aside>
      ) : null}
    </>
  );
}
