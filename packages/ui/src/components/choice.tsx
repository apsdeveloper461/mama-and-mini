import { Check } from 'lucide-react';
import {
  Checkbox as CheckboxPrimitive,
  RadioGroup as RadioPrimitive,
  Switch as SwitchPrimitive,
} from 'radix-ui';
import { useId, type ComponentProps, type ReactNode } from 'react';
import { cn } from '../lib/cn';

type ChoiceLabelProps = {
  label: ReactNode;
  description?: ReactNode;
};

export type CheckboxProps = ComponentProps<typeof CheckboxPrimitive.Root> & ChoiceLabelProps;

export function Checkbox({ label, description, className, id: idProp, ...props }: CheckboxProps) {
  const generated = useId();
  const id = idProp ?? `cb-${generated.replace(/:/g, '')}`;
  const descriptionId = description ? `${id}-description` : undefined;
  return (
    <div className={cn('flex items-start gap-3', className)}>
      <CheckboxPrimitive.Root
        id={id}
        aria-describedby={descriptionId}
        className={cn(
          'mt-0.5 grid size-6 shrink-0 place-items-center rounded-sm border-[1.5px] border-line-input bg-surface',
          'transition-colors duration-150 hover:border-ink',
          'data-[state=checked]:border-action data-[state=checked]:bg-action data-[state=checked]:text-action-ink',
          'disabled:cursor-not-allowed disabled:border-line-strong disabled:bg-disabled-bg',
        )}
        {...props}
      >
        <CheckboxPrimitive.Indicator>
          <Check aria-hidden className="size-4" strokeWidth={3} />
        </CheckboxPrimitive.Indicator>
      </CheckboxPrimitive.Root>
      <div className="flex flex-col">
        <label htmlFor={id} className="cursor-pointer text-body leading-snug text-ink">
          {label}
        </label>
        {description ? (
          <p id={descriptionId} className="text-meta text-ink-muted">
            {description}
          </p>
        ) : null}
      </div>
    </div>
  );
}

export type SwitchProps = ComponentProps<typeof SwitchPrimitive.Root> & ChoiceLabelProps;

export function Switch({ label, description, className, id: idProp, ...props }: SwitchProps) {
  const generated = useId();
  const id = idProp ?? `sw-${generated.replace(/:/g, '')}`;
  const descriptionId = description ? `${id}-description` : undefined;
  return (
    <div className={cn('flex items-start justify-between gap-4', className)}>
      <div className="flex flex-col">
        <label htmlFor={id} className="cursor-pointer text-body text-ink">
          {label}
        </label>
        {description ? (
          <p id={descriptionId} className="text-meta text-ink-muted">
            {description}
          </p>
        ) : null}
      </div>
      <SwitchPrimitive.Root
        id={id}
        aria-describedby={descriptionId}
        className={cn(
          'relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border-[1.5px] border-line-input bg-plum-300',
          'transition-colors duration-150 data-[state=checked]:border-success data-[state=checked]:bg-success',
          'disabled:cursor-not-allowed disabled:opacity-60',
        )}
        {...props}
      >
        <SwitchPrimitive.Thumb className="block size-5 translate-x-0.5 rounded-full bg-surface shadow-e1 transition-transform duration-150 ease-enter data-[state=checked]:translate-x-[22px]" />
      </SwitchPrimitive.Root>
    </div>
  );
}

export type RadioOption = {
  value: string;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
};

export type RadioGroupProps = Omit<ComponentProps<typeof RadioPrimitive.Root>, 'children'> & {
  options: RadioOption[];
  /** "card" renders bordered, tappable cards (delivery and payment choices). */
  appearance?: 'list' | 'card';
};

export function RadioGroup({ options, appearance = 'list', className, ...props }: RadioGroupProps) {
  const groupId = useId().replace(/:/g, '');
  return (
    <RadioPrimitive.Root className={cn('flex flex-col gap-3', className)} {...props}>
      {options.map((option) => {
        const id = `rg-${groupId}-${option.value}`;
        return (
          <label
            key={option.value}
            htmlFor={id}
            className={cn(
              'flex cursor-pointer items-start gap-3',
              appearance === 'card' &&
                'rounded-lg border border-line-strong bg-surface p-4 transition-colors has-[[data-state=checked]]:border-ink has-[[data-state=checked]]:bg-surface-muted',
              option.disabled && 'cursor-not-allowed opacity-60',
            )}
          >
            <RadioPrimitive.Item
              id={id}
              value={option.value}
              disabled={option.disabled}
              className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border-[1.5px] border-line-input bg-surface data-[state=checked]:border-action"
            >
              <RadioPrimitive.Indicator className="size-3 rounded-full bg-action" />
            </RadioPrimitive.Item>
            <span className="flex flex-col">
              <span className="text-body leading-snug text-ink">{option.label}</span>
              {option.description ? (
                <span className="text-meta text-ink-muted">{option.description}</span>
              ) : null}
            </span>
          </label>
        );
      })}
    </RadioPrimitive.Root>
  );
}
