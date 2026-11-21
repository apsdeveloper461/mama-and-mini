'use client';

import { Alert, Button } from '@mm/ui';
import { useActionState } from 'react';
import { resendVerification, type FormState } from '../server/actions';

/** Reminder for unconfirmed emails, with a one-tap way to get a fresh link. */
export function ConfirmEmailReminder({ email }: { email: string }) {
  const [state, action, pending] = useActionState(resendVerification, {} as FormState);
  if (state.done) {
    return (
      <Alert tone="success" title="Link sent">
        Check <strong>{email}</strong> (and your spam folder) for the confirmation link.
      </Alert>
    );
  }
  return (
    <Alert tone="info" title="Please confirm your email">
      <p>We sent a link to {email} so your order updates reach you.</p>
      {state.error ? <p className="mt-1 font-semibold">{state.error}</p> : null}
      <form action={action} className="mt-2">
        <Button type="submit" variant="secondary" loading={pending} loadingLabel="Sending">
          Send a new link
        </Button>
      </form>
    </Alert>
  );
}
