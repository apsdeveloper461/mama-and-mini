import { CircleAlert } from 'lucide-react';
import { createContext, useContext, useId, type ReactNode } from 'react';
import { cn } from '../lib/cn';

type FieldContextValue = {
  id: string;
  describedBy: string | undefined;
  invalid: boolean;
  required: boolean;
};

const FieldContext = createContext<FieldContextValue | null>(null);

/** Gives a control its id and ARIA wiring when rendered inside <Field>. */
export function useField(): FieldContextValue | null {
  return useContext(FieldContext);
}

export type FieldProps = {
  label: ReactNode;
  children: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  /** Shows "(optional)" next to the label — use when most fields in a form are required. */
  optional?: boolean;
  id?: string;
  className?: string;
  /** Visually hide the label (it stays available to screen readers). */
  hideLabel?: boolean;
};

/**
 * Field anatomy shared by storefront and admin: label above, control, hint, then error.
 * Errors are linked with aria-describedby; the form-level error summary handles announcements.
 */
export function Field({
  label,
  children,
  hint,
  error,
  required = false,
  optional = false,
  id: idProp,
  className,
  hideLabel = false,
}: FieldProps) {
  const generated = useId();
  const id = idProp ?? `field-${generated.replace(/:/g, '')}`;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <FieldContext.Provider value={{ id, describedBy, invalid: Boolean(error), required }}>
      <div className={cn('flex flex-col gap-1.5', className)}>
        <label
          htmlFor={id}
          className={cn('text-small font-medium text-ink', hideLabel && 'sr-only')}
        >
          {label}
          {optional ? <span className="font-normal text-ink-muted"> (optional)</span> : null}
        </label>
        {children}
        {hint ? (
          <p id={hintId} className="text-meta text-ink-muted">
            {hint}
          </p>
        ) : null}
        {error ? (
          <p id={errorId} className="flex items-start gap-1.5 text-meta font-medium text-danger">
            <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            <span>{error}</span>
          </p>
        ) : null}
      </div>
    </FieldContext.Provider>
  );
}

/** Merges Field context into a control's props (id, aria-describedby, aria-invalid, required). */
export function useFieldControlProps<T extends { id?: string; 'aria-describedby'?: string }>(
  props: T,
) {
  const field = useField();
  if (!field) return props;
  const describedBy = [props['aria-describedby'], field.describedBy].filter(Boolean).join(' ');
  return {
    ...props,
    id: props.id ?? field.id,
    'aria-describedby': describedBy || undefined,
    'aria-invalid': field.invalid || undefined,
    'aria-required': field.required || undefined,
  };
}
