'use client';

import type { AdminCustomer } from '@mm/contracts';
import { Alert, Button, ConfirmDialog, Field, Spinner, Textarea, notify } from '@mm/ui';
import { Ban, LogOut, Power, ShieldCheck } from 'lucide-react';
import { useState, useTransition, type FormEvent } from 'react';
import {
  addCustomerNote,
  setCustomerCodBlock,
  setCustomerStatus,
  signCustomerOut,
} from '../server/actions';

type Action = 'disable' | 'enable' | 'block' | 'unblock' | 'signout';

const COPY: Record<
  Action,
  { title: string; description: string; confirm: string; needsReason: boolean; danger: boolean }
> = {
  disable: {
    title: 'Turn this account off?',
    description:
      'They are signed out everywhere and cannot sign in again until you turn it back on. Their orders are not changed.',
    confirm: 'Turn account off',
    needsReason: true,
    danger: true,
  },
  enable: {
    title: 'Turn this account back on?',
    description: 'They can sign in and shop again.',
    confirm: 'Turn account on',
    needsReason: true,
    danger: false,
  },
  block: {
    title: 'Block cash on delivery?',
    description:
      'They can still browse, but checkout refuses their orders and suggests WhatsApp instead.',
    confirm: 'Block cash on delivery',
    needsReason: true,
    danger: true,
  },
  unblock: {
    title: 'Allow cash on delivery again?',
    description: 'They can place orders at checkout again.',
    confirm: 'Allow cash on delivery',
    needsReason: false,
    danger: false,
  },
  signout: {
    title: 'Sign out on every device?',
    description:
      'Use this if they lost a phone or think someone else used their account. They can sign in again with their password.',
    confirm: 'Sign out everywhere',
    needsReason: false,
    danger: false,
  },
};

export function CustomerActions({ customer }: { customer: AdminCustomer }) {
  const [action, setAction] = useState<Action | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const open = (next: Action) => {
    setReason('');
    setError(null);
    setAction(next);
  };

  const confirm = () => {
    if (!action) return;
    const copy = COPY[action];
    if (copy.needsReason && reason.trim().length < 3) {
      setError('Add a short reason for the team');
      return;
    }
    startTransition(async () => {
      const result =
        action === 'disable' || action === 'enable'
          ? await setCustomerStatus(customer.id, {
              status: action === 'disable' ? 'disabled' : 'active',
              reason,
            })
          : action === 'block' || action === 'unblock'
            ? await setCustomerCodBlock(customer.id, {
                blocked: action === 'block',
                ...(reason.trim() ? { reason } : {}),
              })
            : await signCustomerOut(customer.id);
      if (result.ok) {
        notify.success(
          {
            disable: 'Account turned off',
            enable: 'Account turned back on',
            block: 'Cash on delivery blocked',
            unblock: 'Cash on delivery allowed',
            signout: 'Signed out everywhere',
          }[action],
        );
        setAction(null);
      } else {
        setError(result.fieldErrors?.reason ?? result.error ?? 'Something went wrong. Try again.');
      }
    });
  };

  const copy = action ? COPY[action] : null;
  return (
    <div className="flex flex-col gap-2">
      {customer.codBlocked ? (
        <Button
          variant="secondary"
          size="sm"
          leadingIcon={<ShieldCheck />}
          onClick={() => open('unblock')}
        >
          Allow cash on delivery
        </Button>
      ) : (
        <Button variant="secondary" size="sm" leadingIcon={<Ban />} onClick={() => open('block')}>
          Block cash on delivery
        </Button>
      )}
      <Button
        variant="secondary"
        size="sm"
        leadingIcon={<LogOut />}
        onClick={() => open('signout')}
        disabled={customer.activeSessions === 0}
      >
        Sign out everywhere
      </Button>
      {customer.status === 'active' ? (
        <Button variant="ghost" size="sm" leadingIcon={<Power />} onClick={() => open('disable')}>
          Turn account off
        </Button>
      ) : (
        <Button variant="ghost" size="sm" leadingIcon={<Power />} onClick={() => open('enable')}>
          Turn account back on
        </Button>
      )}

      {copy ? (
        <ConfirmDialog
          open
          onOpenChange={(next) => (next ? undefined : setAction(null))}
          title={copy.title}
          description={copy.description}
          confirmLabel={copy.confirm}
          tone={copy.danger ? 'danger' : 'default'}
          loading={pending}
          onConfirm={confirm}
        >
          {action !== 'signout' ? (
            <Field
              id="customer-action-reason"
              label="Reason (for the team)"
              required={copy.needsReason}
              optional={!copy.needsReason}
              error={error ?? undefined}
            >
              <Textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={2}
                maxLength={300}
                placeholder={
                  action === 'block' ? 'e.g. Refused 3 parcels without a reason' : undefined
                }
                density="compact"
                className="h-auto py-2"
              />
            </Field>
          ) : error ? (
            <Alert tone="error">{error}</Alert>
          ) : null}
        </ConfirmDialog>
      ) : null}
    </div>
  );
}

export function CustomerNoteForm({ id }: { id: string }) {
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (note.trim().length < 2) {
      setError('Write a note');
      return;
    }
    startTransition(async () => {
      const result = await addCustomerNote(id, note);
      if (result.ok) {
        setNote('');
        setError(null);
        notify.success('Note added');
      } else {
        setError(result.fieldErrors?.note ?? result.error ?? 'Could not add the note');
      }
    });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-2" noValidate>
      <Field id="customer-note" label="Add a note" error={error ?? undefined} hideLabel>
        <Textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={2}
          maxLength={1000}
          placeholder="Add a note for the team (customers never see these)"
          density="compact"
          className="h-auto py-2"
        />
      </Field>
      <Button
        type="submit"
        variant="secondary"
        size="sm"
        className="self-end"
        disabled={pending}
        leadingIcon={pending ? <Spinner /> : undefined}
      >
        Add note
      </Button>
    </form>
  );
}
