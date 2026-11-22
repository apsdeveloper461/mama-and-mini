'use client';

import {
  MY_CANCEL_REASONS,
  MY_CANCEL_REASON_LABELS,
  type MyCancelReason,
  type OrderStatus,
} from '@mm/contracts';
import { Alert, Button, ConfirmDialog, RadioGroup, notify } from '@mm/ui';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { cancelMyOrder } from '../server/account-actions';

/** "Cancel order" while it isn't packed yet (docs/PLAN.md §3.4). Asks why, gently. */
export function CancelOrderButton({
  orderNumber,
  status,
}: {
  orderNumber: string;
  status: OrderStatus;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<MyCancelReason>('changed_mind');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const confirm = () => {
    setError(null);
    startTransition(async () => {
      const result = await cancelMyOrder(orderNumber, { reason, expectedStatus: status });
      if (result.ok) {
        notify.success(`Order ${orderNumber} is cancelled`);
        setOpen(false);
        router.refresh();
      } else if (result.signedOut) {
        router.push(`/account/login?next=/account/orders/${orderNumber}`);
      } else {
        setError(result.error ?? 'We could not cancel this order. Please message us on WhatsApp.');
        router.refresh();
      }
    });
  };

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Cancel order
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`Cancel order ${orderNumber}?`}
        description="Nothing is charged for a cancelled order. You are always welcome to order again."
        confirmLabel={`Cancel order ${orderNumber}`}
        cancelLabel="Keep my order"
        tone="danger"
        loading={pending}
        onConfirm={confirm}
      >
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-small font-medium text-ink">Mind telling us why?</legend>
          {error ? <Alert tone="error">{error}</Alert> : null}
          <RadioGroup
            value={reason}
            onValueChange={(value) => setReason(value as MyCancelReason)}
            options={MY_CANCEL_REASONS.map((value) => ({
              value,
              label: MY_CANCEL_REASON_LABELS[value],
            }))}
          />
        </fieldset>
      </ConfirmDialog>
    </>
  );
}
