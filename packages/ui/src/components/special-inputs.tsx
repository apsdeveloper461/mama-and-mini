import { formatPhonePK, normalizePhonePK, suggestEmailCorrection } from '@mm/utils';
import { Eye, EyeOff, Minus, Plus } from 'lucide-react';
import { useState, type ChangeEvent, type FocusEvent } from 'react';
import { cn } from '../lib/cn';
import { IconButton } from './button';
import { Input, type InputProps } from './input';

export type PhoneInputPKProps = Omit<InputProps, 'type' | 'onChange'> & {
  onChange?: (event: ChangeEvent<HTMLInputElement>) => void;
  /** Called with the E.164 number (+923001234567) or null while the input is not a valid PK mobile. */
  onValueChange?: (e164: string | null, raw: string) => void;
};

/** Accepts 0300 1234567, +92 300 1234567, 923001234567…; tidies the display on blur. */
export function PhoneInputPK({ onChange, onBlur, onValueChange, ...props }: PhoneInputPKProps) {
  return (
    <Input
      type="tel"
      inputMode="tel"
      autoComplete="tel"
      placeholder="0300 1234567"
      maxLength={16}
      onChange={(event) => {
        onChange?.(event);
        onValueChange?.(normalizePhonePK(event.target.value), event.target.value);
      }}
      onBlur={(event: FocusEvent<HTMLInputElement>) => {
        const e164 = normalizePhonePK(event.target.value);
        if (e164) {
          event.target.value = formatPhonePK(e164);
          onValueChange?.(e164, event.target.value);
        }
        onBlur?.(event);
      }}
      {...props}
    />
  );
}

export type EmailInputProps = Omit<InputProps, 'type'> & {
  /** Called when the customer accepts a typo suggestion. */
  onSuggestionAccept?: (corrected: string) => void;
};

/** Email field with a friendly "Did you mean …?" hint for common domain typos. Never blocks submission. */
export function EmailInput({ onBlur, onSuggestionAccept, ...props }: EmailInputProps) {
  const [suggestion, setSuggestion] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-1.5">
      <Input
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        onBlur={(event) => {
          setSuggestion(suggestEmailCorrection(event.target.value));
          onBlur?.(event);
        }}
        {...props}
      />
      {suggestion ? (
        <p className="text-meta text-ink-muted" aria-live="polite">
          Did you mean{' '}
          <button
            type="button"
            className="font-semibold text-link underline underline-offset-2 hover:text-link-hover"
            onClick={() => {
              onSuggestionAccept?.(suggestion);
              setSuggestion(null);
            }}
          >
            {suggestion}
          </button>
          ?
        </p>
      ) : null}
    </div>
  );
}

export type OtpInputProps = Omit<InputProps, 'type' | 'maxLength' | 'onChange'> & {
  length?: number;
  onValueChange?: (code: string) => void;
};

/** One field for a numeric one-time code; supports paste and SMS/email autofill. */
export function OtpInput({ length = 6, className, onValueChange, ...props }: OtpInputProps) {
  return (
    <Input
      type="text"
      inputMode="numeric"
      autoComplete="one-time-code"
      pattern={`[0-9]{${length}}`}
      maxLength={length}
      className={cn('text-center font-semibold tracking-[0.5em] tabular-nums text-h3', className)}
      onChange={(event) => {
        const digits = event.target.value.replace(/\D/g, '').slice(0, length);
        if (digits !== event.target.value) event.target.value = digits;
        onValueChange?.(digits);
      }}
      {...props}
    />
  );
}

export type QuantityStepperProps = {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  label?: string;
  disabled?: boolean;
  className?: string;
};

/** 44px +/− buttons around a typed value that is always clamped to [min, max]. */
export function QuantityStepper({
  value,
  onChange,
  min = 1,
  max = 99,
  label = 'Quantity',
  disabled = false,
  className,
}: QuantityStepperProps) {
  const clamp = (next: number) => Math.min(max, Math.max(min, Number.isFinite(next) ? next : min));
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        'inline-flex items-center rounded-full border border-line-input bg-surface',
        disabled && 'opacity-60',
        className,
      )}
    >
      <IconButton
        label={`Decrease ${label.toLowerCase()}`}
        disabled={disabled || value <= min}
        onClick={() => onChange(clamp(value - 1))}
        className="disabled:bg-transparent"
      >
        <Minus />
      </IconButton>
      <input
        type="number"
        inputMode="numeric"
        aria-label={label}
        min={min}
        max={max}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(clamp(Number.parseInt(event.target.value, 10)))}
        className="w-10 [appearance:textfield] bg-transparent text-center text-body font-semibold text-ink tabular-nums focus:outline-none [&::-webkit-inner-spin-button]:appearance-none"
      />
      <IconButton
        label={`Increase ${label.toLowerCase()}`}
        disabled={disabled || value >= max}
        onClick={() => onChange(clamp(value + 1))}
        className="disabled:bg-transparent"
      >
        <Plus />
      </IconButton>
    </div>
  );
}

export type PasswordInputProps = Omit<InputProps, 'type'>;

/**
 * Password field with a show/hide toggle (docs/PLAN.md §5.4). Paste is always allowed (WCAG 3.3.8);
 * pass autoComplete="current-password" or "new-password" so password managers fill it correctly.
 */
export function PasswordInput({ className, ...props }: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Input
        type={visible ? 'text' : 'password'}
        spellCheck={false}
        autoCapitalize="none"
        className={cn('pr-14', className)}
        {...props}
      />
      <IconButton
        label={visible ? 'Hide password' : 'Show password'}
        size="icon"
        className="absolute top-1/2 right-1 -translate-y-1/2"
        onClick={() => setVisible((value) => !value)}
      >
        {visible ? <EyeOff /> : <Eye />}
      </IconButton>
    </div>
  );
}
