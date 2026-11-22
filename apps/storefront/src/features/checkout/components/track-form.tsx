'use client';

import type { StoreOrder } from '@mm/contracts';
import { Alert, Button, Field, Input, PhoneInputPK } from '@mm/ui';
import { formatDateTimePK } from '@mm/utils';
import { useState, useTransition, type FormEvent } from 'react';
import { trackOrder } from '../server/actions';
import { OrderItems, OrderProgress } from './order-view';

/**
 * Guest order tracking (docs/PLAN.md §3.4): order number and the phone it was placed with. Shows
 * progress and items, never the full address.
 */
export function TrackForm({ initialNumber }: { initialNumber: string }) {
  const [orderNumber, setOrderNumber] = useState(initialNumber);
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [order, setOrder] = useState<StoreOrder | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await trackOrder(orderNumber.trim(), phone);
      if (result.ok) setOrder(result.order);
      else {
        setOrder(null);
        setError(result.error);
      }
    });
  };

  return (
    <>
      <form
        onSubmit={submit}
        noValidate
        className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-5"
      >
        <Field
          id="track-number"
          label="Order number"
          hint="From your confirmation, like MM-10234."
          required
        >
          <Input
            value={orderNumber}
            onChange={(event) => setOrderNumber(event.target.value)}
            autoCapitalize="characters"
            spellCheck={false}
          />
        </Field>
        <Field id="track-phone" label="Mobile number used for the order" required>
          <PhoneInputPK value={phone} onChange={(event) => setPhone(event.target.value)} />
        </Field>
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Button type="submit" size="lg" loading={pending} loadingLabel="Finding your order">
          Track order
        </Button>
      </form>

      {order ? (
        <div className="mt-8" aria-live="polite">
          <h2 className="text-h2 font-semibold text-ink">
            Order <span className="tabular-nums">{order.orderNumber}</span>
          </h2>
          <p className="mt-1 text-small text-ink-muted">
            Placed {formatDateTimePK(order.placedAt)} · delivering to {order.delivery.city}
          </p>
          {order.courier ? (
            <p className="mt-3 rounded-md bg-mini p-3 text-small text-ink">
              Sent with {order.courier.name}. Tracking number:{' '}
              <strong className="tabular-nums">{order.courier.trackingNumber}</strong>
            </p>
          ) : null}
          <div className="mt-6 grid gap-8 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <OrderProgress order={order} />
            <div className="rounded-lg border border-line bg-surface p-5">
              <OrderItems order={order} />
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
