import { Button } from '@mm/ui';
import Link from 'next/link';
import { ScrollStage } from '@/components/motion/scroll-stage';

/** Words drawn in italics with an underline, as the sentence fills in. */
const KEY_WORDS = new Set(['giggle,', 'self-care,', 'hand-picked']);

const STATEMENT =
  'Moms deserve one place they can trust: toys that make little ones giggle, kitchen helpers, home touches and a little self-care, each one hand-picked for quality and value.';

/**
 * The brand promise in large type. Its words fill in from faint to full as the shopper reads down
 * the page (screen readers and reduced motion get the plain sentence).
 */
export function PromiseStatement() {
  const words = STATEMENT.split(' ');
  return (
    <ScrollStage className="bg-canvas py-20 lg:py-32" aria-labelledby="promise-heading">
      <div className="container-page">
        <p className="label-mono text-ink-muted">Our promise</p>
        <h2 id="promise-heading" className="sr-only">
          Our promise
        </h2>
        <p className="mt-6 max-w-5xl font-display text-[clamp(1.75rem,4vw,3.5rem)] leading-[1.15] text-ink">
          <span className="sr-only">{STATEMENT}</span>
          <span aria-hidden="true">
            {words.map((word, index) => (
              <span
                key={index}
                className={KEY_WORDS.has(word) ? 'statement-word statement-key' : 'statement-word'}
                style={{ '--k': index / words.length } as React.CSSProperties}
              >
                {word}{' '}
              </span>
            ))}
          </span>
        </p>
        <p className="mt-8 font-kids text-h3 text-accent">
          Because when Mama smiles, Mini smiles too.
        </p>
        <Button asChild variant="secondary" size="lg" className="mt-8">
          <Link href="/about">Our story</Link>
        </Button>
      </div>
    </ScrollStage>
  );
}
