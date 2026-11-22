import { CircleAlert } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { cn } from '../lib/cn';

export type FormError = { fieldId: string; message: string };

export type FormErrorSummaryProps = {
  errors: FormError[];
  title?: string;
  className?: string;
  /**
   * Pass something that changes on every submit attempt (a counter, the action state). The summary
   * takes focus when errors first appear and on each new attempt — never while someone is typing.
   */
  focusKey?: unknown;
};

/**
 * Shown at the top of a form after a failed submit. Receives focus so keyboard and screen-reader
 * users land on the list; each item links to (and focuses) the field that needs attention.
 */
export function FormErrorSummary({
  errors,
  title = 'Please check the following',
  className,
  focusKey,
}: FormErrorSummaryProps) {
  const ref = useRef<HTMLDivElement>(null);
  const hasErrors = errors.length > 0;

  useEffect(() => {
    if (hasErrors) ref.current?.focus();
  }, [hasErrors, focusKey]);

  if (errors.length === 0) return null;

  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="alert"
      aria-labelledby="form-error-summary-title"
      className={cn('rounded-lg border border-danger bg-danger-bg p-4 text-danger', className)}
    >
      <p id="form-error-summary-title" className="flex items-center gap-2 font-semibold">
        <CircleAlert aria-hidden className="size-5" />
        {title}
      </p>
      <ul className="mt-2 list-disc space-y-1 pl-9 text-small">
        {errors.map((error) => (
          <li key={error.fieldId}>
            <a
              href={`#${error.fieldId}`}
              className="underline underline-offset-2"
              onClick={(event) => {
                const field = document.getElementById(error.fieldId);
                if (field) {
                  event.preventDefault();
                  field.focus();
                  field.scrollIntoView({ block: 'center' });
                }
              }}
            >
              {error.message}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
