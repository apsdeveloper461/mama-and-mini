import { cn } from '@mm/ui/server';

/**
 * Text whose letters rise into place one after another on first paint (CSS only, no JavaScript).
 * Screen readers get the plain text once; the split letters are hidden from them. Words never
 * break apart across lines.
 */
export function RiseText({
  text,
  className,
  delayMs = 0,
}: {
  text: string;
  className?: string;
  /** When this line starts, so stacked lines follow each other. */
  delayMs?: number;
}) {
  let index = 0;
  return (
    <span className={cn('rise-line', className)}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" style={{ '--d': `${delayMs}ms` } as React.CSSProperties}>
        {text.split(' ').map((word, w) => (
          <span key={w}>
            {w > 0 ? ' ' : null}
            <span className="rise-word">
              {[...word].map((char, c) => (
                <span
                  key={c}
                  className="rise-char"
                  style={{ '--i': index++ } as React.CSSProperties}
                >
                  {char}
                </span>
              ))}
            </span>
          </span>
        ))}
      </span>
    </span>
  );
}
