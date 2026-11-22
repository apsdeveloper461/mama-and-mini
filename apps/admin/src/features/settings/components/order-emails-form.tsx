'use client';

import {
  CUSTOMER_ORDER_STATUS_LABELS,
  ORDER_STATUSES,
  type OrderEmailSettings,
  type OrderStatus,
} from '@mm/contracts';
import { Alert, Button, Switch, notify } from '@mm/ui';
import { useState, useTransition, type FormEvent } from 'react';
import { saveOrderEmails } from '../server/actions';

/** When each email goes out, in the customer's words. */
const WHEN: Record<OrderStatus, string> = {
  pending_confirmation: 'Right after checkout: "We got your order"',
  confirmed: 'After the confirmation call',
  packed: 'When the parcel is packed',
  shipped: 'With the courier and tracking number',
  delivery_failed: 'When the courier could not deliver',
  delivered: 'When the parcel is delivered',
  return_requested: 'When a return is started',
  returned: 'When the returned items arrive',
  refunded: 'When the refund is sent',
  cancelled: 'When the order is cancelled',
};

export function OrderEmailsForm({ initial }: { initial: OrderEmailSettings }) {
  const [saved, setSaved] = useState(initial);
  const [value, setValue] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const changed = ORDER_STATUSES.some((status) => value[status] !== saved[status]);
  const onCount = ORDER_STATUSES.filter((status) => value[status]).length;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await saveOrderEmails(value);
      if (result.ok) {
        setSaved(result.data);
        setValue(result.data);
        notify.success('Order email settings saved');
      } else {
        setError(result.error ?? 'Could not save. Try again.');
      }
    });
  };

  return (
    <section
      aria-labelledby="order-emails-title"
      className="rounded-lg border border-line bg-surface"
    >
      <form onSubmit={submit} noValidate>
        <div className="border-b border-line p-5">
          <h2 id="order-emails-title" className="text-h3 font-semibold text-ink">
            Order emails
          </h2>
          <p className="mt-1 max-w-prose text-small text-ink-muted">
            Which updates customers get by email. Staff can still choose not to email on any single
            change.
          </p>
        </div>
        <ul className="divide-y divide-line">
          {ORDER_STATUSES.map((status) => (
            <li key={status} className="px-5 py-4">
              <Switch
                id={`order-email-${status}`}
                label={CUSTOMER_ORDER_STATUS_LABELS[status]}
                description={WHEN[status]}
                checked={value[status]}
                onCheckedChange={(checked) =>
                  setValue((current) => ({ ...current, [status]: checked }))
                }
                disabled={pending}
              />
            </li>
          ))}
        </ul>
        <div className="flex flex-col gap-3 border-t border-line p-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-small text-ink-muted" aria-live="polite">
            {onCount} of {ORDER_STATUSES.length} emails on
            {changed ? ' once you save.' : '. Everything is saved.'}
          </p>
          <div className="flex items-center gap-3">
            {changed ? (
              <Button
                type="button"
                variant="ghost"
                onClick={() => setValue(saved)}
                disabled={pending}
              >
                Discard
              </Button>
            ) : null}
            <Button type="submit" loading={pending} disabled={!changed}>
              Save email settings
            </Button>
          </div>
        </div>
        {error ? (
          <Alert tone="error" className="mx-5 mb-5">
            {error}
          </Alert>
        ) : null}
      </form>
    </section>
  );
}
