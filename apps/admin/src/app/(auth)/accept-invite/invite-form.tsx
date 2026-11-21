'use client';

import { ADMIN_PASSWORD_MIN } from '@mm/contracts';
import { Button, Field, Input } from '@mm/ui';
import { CircleAlert } from 'lucide-react';
import { useActionState } from 'react';
import { acceptInvite, type InviteState } from '../actions';

export function InviteForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(acceptInvite, {} as InviteState);
  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      <div>
        <p className="font-display text-[1.5rem] leading-tight font-semibold text-brand">
          Mama <span className="text-brand-sun">&amp;</span> Mini
        </p>
        <h1 className="mt-2 font-display text-h2 font-semibold text-ink">Set your password</h1>
        <p className="mt-1 text-small text-ink-muted">
          You&apos;ll use it with your email to sign in to the admin.
        </p>
      </div>
      {state.error || !token ? (
        <div
          role="alert"
          className="flex gap-2 rounded-md border border-danger bg-danger-bg p-3 text-small text-danger"
        >
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>
            {state.error ?? 'This invite link is incomplete. Open it again from your email.'}
          </span>
        </div>
      ) : null}
      <input type="hidden" name="token" value={token} />
      <Field
        label="New password"
        hint={`At least ${ADMIN_PASSWORD_MIN} characters. A phrase of a few words works well.`}
        error={state.fieldErrors?.password}
        required
      >
        <Input name="password" type="password" autoComplete="new-password" autoFocus />
      </Field>
      <Field label="Confirm password" error={state.fieldErrors?.confirm} required>
        <Input name="confirm" type="password" autoComplete="new-password" />
      </Field>
      <Button
        type="submit"
        size="lg"
        fullWidth
        loading={pending}
        loadingLabel="Saving your password"
        disabled={!token}
      >
        Set password
      </Button>
    </form>
  );
}
