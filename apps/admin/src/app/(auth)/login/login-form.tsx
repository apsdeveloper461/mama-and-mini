'use client';

import { Alert, Button, EmailInput, Field, OtpInput, PasswordInput } from '@mm/ui';
import { MailCheck } from 'lucide-react';
import Link from 'next/link';
import { useActionState, useEffect, useState } from 'react';
import { submitCredentials, verifyOrResend, type LoginState } from '../actions';

function useSecondsUntil(iso: string | undefined): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!iso) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [iso]);
  return iso ? Math.max(0, Math.ceil((new Date(iso).getTime() - now) / 1000)) : 0;
}

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** Two-step admin sign-in (docs/PLAN.md §5.5): email + password, then the emailed code when required. */
export function LoginForm({ next, notice }: { next: string; notice?: string }) {
  const [state, action, pending] = useActionState(
    (previous: LoginState, form: FormData) =>
      previous.step === 'credentials'
        ? submitCredentials(previous, form)
        : verifyOrResend(previous, form),
    { step: 'credentials' } as LoginState,
  );
  const expiresIn = useSecondsUntil(state.step === 'verify' ? state.expiresAt : undefined);
  const resendIn = useSecondsUntil(state.step === 'verify' ? state.resendAvailableAt : undefined);

  if (state.step === 'verify') {
    return (
      <form action={action} className="flex flex-col gap-5" noValidate>
        <div className="flex flex-col items-start gap-3">
          <span className="grid size-12 place-items-center rounded-full bg-mini text-success">
            <MailCheck aria-hidden className="size-6" />
          </span>
          <h1 className="font-display text-h2 font-semibold text-ink">Check your email</h1>
          <p className="text-small text-ink-muted">
            We sent a 6-digit code to{' '}
            <span className="font-semibold text-ink">{state.maskedEmail}</span>.{' '}
            {expiresIn > 0
              ? `It expires in ${clock(expiresIn)}.`
              : 'It has expired — start again for a new one.'}
          </p>
        </div>
        {state.error ? <Alert tone="error">{state.error}</Alert> : null}
        {state.notice ? <Alert tone="info">{state.notice}</Alert> : null}
        <input type="hidden" name="next" value={next} />
        <Field label="Sign-in code" hint="Paste it or type the 6 digits.">
          <OtpInput name="code" autoFocus required />
        </Field>
        <Button
          type="submit"
          name="intent"
          value="verify"
          size="lg"
          fullWidth
          loading={pending}
          loadingLabel="Checking your code"
        >
          Verify and sign in
        </Button>
        <div className="flex flex-wrap items-center justify-between gap-2 text-small">
          <Button
            type="submit"
            name="intent"
            value="resend"
            variant="link"
            disabled={pending || resendIn > 0}
            formNoValidate
          >
            {resendIn > 0 ? `Resend code in ${clock(resendIn)}` : 'Resend code'}
          </Button>
          <Link
            href="/login"
            className="text-ink-muted underline underline-offset-4 hover:text-ink"
          >
            Use a different account
          </Link>
        </div>
      </form>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      <div>
        <p className="font-display text-[1.5rem] leading-tight font-semibold text-brand">
          Mama <span className="text-brand-sun">&amp;</span> Mini
        </p>
        <h1 className="mt-2 font-display text-h2 font-semibold text-ink">Sign in to the admin</h1>
      </div>
      {notice && !state.error ? <Alert tone="info">{notice}</Alert> : null}
      {state.error ? <Alert tone="error">{state.error}</Alert> : null}
      <input type="hidden" name="next" value={next} />
      <Field label="Email" error={state.fieldErrors?.email} required>
        <EmailInput name="email" autoComplete="username" defaultValue={state.email} autoFocus />
      </Field>
      <Field label="Password" error={state.fieldErrors?.password} required>
        <PasswordInput name="password" autoComplete="current-password" />
      </Field>
      <Button type="submit" size="lg" fullWidth loading={pending} loadingLabel="Signing in">
        Continue
      </Button>
    </form>
  );
}
