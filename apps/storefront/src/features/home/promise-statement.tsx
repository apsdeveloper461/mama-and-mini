import { Button } from '@mm/ui';
import Link from 'next/link';

const KEY_WORDS = new Set(['giggle,', 'self-care,', 'hand-picked']);

const STATEMENT =
  'Moms deserve one place they can trust: toys that make little ones giggle, kitchen helpers, home touches and a little self-care, each one hand-picked for quality and value.';

/** The brand promise stays fully readable without scroll-linked fades. */
export function PromiseStatement() {
  const words = STATEMENT.split(' ');
  return (
    <section className="bg-canvas py-16 lg:py-24" aria-labelledby="promise-heading">
      <div className="container-page">
        <p className="label-mono text-ink-muted">Our promise</p>
        <h2 id="promise-heading" className="sr-only">
          Our promise
        </h2>
        <p className="mt-6 max-w-5xl font-display text-[clamp(1.75rem,4vw,3.5rem)] leading-[1.15] text-ink">
          {words.map((word, index) => (
            <span key={index} className={KEY_WORDS.has(word) ? 'statement-key' : undefined}>
              {word}{' '}
            </span>
          ))}
        </p>
        <p className="mt-8 font-kids text-h3 text-accent">
          Because when Mama smiles, Mini smiles too.
        </p>
        <Button asChild variant="secondary" size="lg" className="mt-8">
          <Link href="/about">Our story</Link>
        </Button>
      </div>
    </section>
  );
}
