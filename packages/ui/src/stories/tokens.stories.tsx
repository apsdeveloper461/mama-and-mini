import {
  contrastRatio,
  palette,
  resolveColor,
  semanticColors,
  typeScale,
  type SemanticColor,
} from '@mm/design-tokens';
import type { Meta, StoryObj } from '@storybook/react-vite';

const meta: Meta = { title: 'Foundations/Tokens' };
export default meta;

export const SemanticColours: StoryObj = {
  render: () => (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
      {(Object.keys(semanticColors) as SemanticColor[]).map((token) => {
        const hex = resolveColor(token);
        return (
          <div key={token} className="overflow-hidden rounded-lg border border-line bg-surface">
            <div className="h-16" style={{ backgroundColor: hex }} />
            <div className="p-3 text-meta">
              <p className="font-semibold text-ink">{token}</p>
              <p className="text-ink-muted">
                {semanticColors[token]} · {hex}
              </p>
              <p className="text-ink-muted">
                on white {contrastRatio(hex, palette.white).toFixed(1)}:1
              </p>
            </div>
          </div>
        );
      })}
    </div>
  ),
};

export const Typography: StoryObj = {
  render: () => (
    <div className="space-y-4">
      <p className="font-display font-extrabold text-display text-brand">Everything Mama loves</p>
      <h1 className="font-display font-extrabold text-h1 text-ink">Heading 1 — Playfair Display</h1>
      <h2 className="font-display font-extrabold text-h2 text-ink">Heading 2 — Playfair Display</h2>
      <h3 className="text-h3 font-semibold text-ink">Heading 3 — Poppins semibold</h3>
      <p className="font-kids text-h2 text-success">Mini World — Fredoka</p>
      <p className="max-w-prose text-body text-ink">
        Body — Poppins 16px. Every product is hand-picked for quality and value. Pay on delivery,
        check your parcel before you pay, and return easily if it&apos;s not right.
      </p>
      <p className="text-small text-ink-muted">Small — 14px secondary text</p>
      <p className="text-meta text-ink-muted">Meta — 13px</p>
      <p className="text-price font-semibold text-ink">Rs 1,299</p>
      <ul className="text-meta text-ink-muted">
        {Object.entries(typeScale).map(([name, [size, lh]]) => (
          <li key={name}>
            {name}: {size} / {lh}
          </li>
        ))}
      </ul>
    </div>
  ),
};

// Full class names (not template strings) so Tailwind can see them.
const shadowClasses = { e1: 'shadow-e1', e2: 'shadow-e2', e3: 'shadow-e3' } as const;
const radiusClasses = {
  sm: 'rounded-sm',
  md: 'rounded-md',
  lg: 'rounded-lg',
  xl: 'rounded-xl',
} as const;

export const RadiiAndElevation: StoryObj = {
  render: () => (
    <div className="flex flex-wrap gap-6">
      {Object.entries(shadowClasses).map(([name, className]) => (
        <div
          key={name}
          className={`grid size-32 place-items-center rounded-lg bg-surface text-small text-ink ${className}`}
        >
          shadow-{name}
        </div>
      ))}
      {Object.entries(radiusClasses).map(([name, className]) => (
        <div
          key={name}
          className={`grid size-32 place-items-center border border-line-strong bg-mama text-small text-ink ${className}`}
        >
          rounded-{name}
        </div>
      ))}
    </div>
  ),
};
