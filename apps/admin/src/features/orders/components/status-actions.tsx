'use client';

import {
  ORDER_ACTION_LABELS,
  ORDER_STATUSES,
  ORDER_STATUS_LABELS,
  REFUND_METHODS,
  REFUND_METHOD_LABELS,
  transitionNeedsReason,
  type AdminOrder,
  type OrderStatus,
  type RefundMethod,
  type RestockDecision,
} from '@mm/contracts';
import {
  Alert,
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  Field,
  Input,
  RadioGroup,
  Select,
  Spinner,
  Textarea,
  notify,
} from '@mm/ui';
import { formatPKR } from '@mm/utils';
import { Wrench } from 'lucide-react';
import { useState, useTransition, type FormEvent } from 'react';
import { changeOrderStatus, correctOrderStatus } from '../server/actions';

/** Moves that end or undo work get a quieter button than the next step forward. */
const SECONDARY: OrderStatus[] = ['cancelled', 'delivery_failed', 'delivered'];

const REASON_HINTS: Partial<Record<OrderStatus, string>> = {
  cancelled: 'Why is it cancelled? e.g. customer not reachable after 3 calls',
  delivery_failed: 'What did the courier report? e.g. customer not home, wrong address',
  delivered: 'Why is the return declined?',
  returned: 'What happened to the parcel?',
};

export function StatusActions({ order, canCorrect }: { order: AdminOrder; canCorrect: boolean }) {
  const [target, setTarget] = useState<OrderStatus | null>(null);
  const [correcting, setCorrecting] = useState(false);
  const ordered = [...order.nextStatuses].sort(
    (a, b) => Number(SECONDARY.includes(a)) - Number(SECONDARY.includes(b)),
  );

  return (
    <div className="flex flex-col gap-3">
      {ordered.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {ordered.map((to, index) => (
            <Button
              key={to}
              variant={index === 0 && !SECONDARY.includes(to) ? 'primary' : 'secondary'}
              onClick={() => setTarget(to)}
            >
              {order.status === 'return_requested' && to === 'delivered'
                ? 'Decline return'
                : order.status === 'delivery_failed' && to === 'shipped'
                  ? 'Ship again'
                  : ORDER_ACTION_LABELS[to]}
            </Button>
          ))}
        </div>
      ) : (
        <p className="text-small text-ink-muted">
          {order.status === 'cancelled' || order.status === 'refunded'
            ? 'This order is closed.'
            : order.status === 'delivered'
              ? 'The return window has closed.'
              : 'Nothing for you to do on this order.'}
        </p>
      )}
      {canCorrect ? (
        <button
          type="button"
          onClick={() => setCorrecting(true)}
          className="inline-flex items-center gap-1.5 self-start text-meta text-ink-muted underline underline-offset-4 hover:text-ink"
        >
          <Wrench aria-hidden className="size-3.5" /> Correct the status
        </button>
      ) : null}
      {target ? <StatusDialog order={order} to={target} onClose={() => setTarget(null)} /> : null}
      {correcting ? <CorrectionDialog order={order} onClose={() => setCorrecting(false)} /> : null}
    </div>
  );
}

function StatusDialog({
  order,
  to,
  onClose,
}: {
  order: AdminOrder;
  to: OrderStatus;
  onClose: () => void;
}) {
  const needsReason = transitionNeedsReason(order.status, to);
  const [note, setNote] = useState('');
  const [notify_, setNotify] = useState(true);
  const [message, setMessage] = useState('');
  const [courierName, setCourierName] = useState(order.courier?.name ?? '');
  const [trackingNumber, setTrackingNumber] = useState(order.courier?.trackingNumber ?? '');
  const [decisions, setDecisions] = useState<Record<string, RestockDecision>>(() =>
    Object.fromEntries(order.items.map((item) => [item.id, 'restock' as RestockDecision])),
  );
  const [method, setMethod] = useState<RefundMethod>('bank_transfer');
  const [reference, setReference] = useState('');
  const [amount, setAmount] = useState(String(order.totalMinor / 100));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const title =
    order.status === 'return_requested' && to === 'delivered'
      ? 'Decline the return'
      : ORDER_ACTION_LABELS[to];

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const local: Record<string, string> = {};
    if (needsReason && note.trim().length < 3) local.note = 'Add a short reason for the team';
    if (to === 'shipped' && !courierName.trim()) local.courierName = 'Enter the courier';
    if (to === 'shipped' && !trackingNumber.trim())
      local.trackingNumber = 'Enter the tracking number';
    const amountMinor = Math.round(Number(amount) * 100);
    if (to === 'refunded') {
      if (!Number.isFinite(amountMinor) || amountMinor < 1)
        local['refund.amountMinor'] = 'Enter the amount';
      else if (amountMinor > order.totalMinor)
        local['refund.amountMinor'] = `At most ${formatPKR(order.totalMinor)}`;
      if (reference.trim().length < 2) local['refund.reference'] = 'Add the transaction ID';
    }
    setErrors(local);
    setFormError(null);
    if (Object.keys(local).length > 0) return;

    startTransition(async () => {
      const result = await changeOrderStatus(order.orderNumber, {
        to,
        expectedVersion: order.version,
        note,
        notifyCustomer: notify_,
        customerMessage: notify_ ? message : '',
        ...(to === 'shipped' ? { courierName, trackingNumber } : {}),
        ...(to === 'returned'
          ? {
              items: Object.entries(decisions).map(([orderItemId, decision]) => ({
                orderItemId,
                decision,
              })),
            }
          : {}),
        ...(to === 'refunded' ? { refund: { method, reference, amountMinor } } : {}),
      });
      if (result.ok) {
        notify.success(`${order.orderNumber} is now ${ORDER_STATUS_LABELS[to].toLowerCase()}`);
        onClose();
      } else {
        setErrors(result.fieldErrors ?? {});
        setFormError(result.error ?? null);
      }
    });
  };

  return (
    <Dialog open onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent size="md">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          {order.orderNumber} · {order.customer.name} · {formatPKR(order.totalMinor)}
        </DialogDescription>
        <form onSubmit={submit} className="mt-5 flex flex-col gap-5" noValidate>
          {formError ? <Alert tone="error">{formError}</Alert> : null}

          {to === 'shipped' ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="ship-courier" label="Courier" error={errors.courierName} required>
                <Input
                  value={courierName}
                  onChange={(e) => setCourierName(e.target.value)}
                  placeholder="e.g. TCS, Leopards, M&P"
                  maxLength={60}
                  density="compact"
                  autoFocus
                />
              </Field>
              <Field
                id="ship-tracking"
                label="Tracking number"
                error={errors.trackingNumber}
                required
              >
                <Input
                  value={trackingNumber}
                  onChange={(e) => setTrackingNumber(e.target.value)}
                  maxLength={60}
                  density="compact"
                />
              </Field>
            </div>
          ) : null}

          {to === 'returned' ? (
            <fieldset className="flex flex-col gap-3">
              <legend className="mb-1 text-small font-medium text-ink">
                What happens to each item?
              </legend>
              {errors.items ? <Alert tone="error">{errors.items}</Alert> : null}
              {order.items.map((item) => (
                <div key={item.id} className="rounded-md border border-line p-3">
                  <p className="text-small font-medium text-ink">
                    {item.quantity} × {item.title}
                    {item.variantTitle === 'Default' ? '' : ` · ${item.variantTitle}`}
                  </p>
                  <RadioGroup
                    className="mt-2 flex-row flex-wrap gap-x-6"
                    value={decisions[item.id]}
                    onValueChange={(value) =>
                      setDecisions((current) => ({
                        ...current,
                        [item.id]: value as RestockDecision,
                      }))
                    }
                    options={[
                      { value: 'restock', label: 'Back to stock' },
                      { value: 'write_off', label: 'Write off (damaged)' },
                    ]}
                  />
                </div>
              ))}
            </fieldset>
          ) : null}

          {to === 'refunded' ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="refund-method" label="Paid by" required>
                <Select
                  value={method}
                  onChange={(e) => setMethod(e.target.value as RefundMethod)}
                  density="compact"
                >
                  {REFUND_METHODS.map((value) => (
                    <option key={value} value={value}>
                      {REFUND_METHOD_LABELS[value]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                id="refund-amount"
                label="Amount (Rs)"
                error={errors['refund.amountMinor']}
                required
              >
                <Input
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  inputMode="decimal"
                  density="compact"
                />
              </Field>
              <Field
                id="refund-reference"
                label="Transaction ID or reference"
                error={errors['refund.reference']}
                required
                className="sm:col-span-2"
              >
                <Input
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  maxLength={100}
                  density="compact"
                />
              </Field>
            </div>
          ) : null}

          <Field
            id="status-note"
            label={needsReason ? 'Reason (for the team)' : 'Note for the team'}
            error={errors.note}
            required={needsReason}
            optional={!needsReason}
          >
            <Textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              maxLength={1000}
              placeholder={REASON_HINTS[to] ?? 'Anything the team should know'}
              density="compact"
              className="h-auto py-2"
            />
          </Field>

          <div className="flex flex-col gap-3 rounded-md bg-surface-muted p-3">
            <Checkbox
              checked={notify_}
              onCheckedChange={(checked) => setNotify(checked === true)}
              label="Email the customer"
              description="Sent if this status's email is switched on in Settings."
            />
            {notify_ ? (
              <Field id="status-message" label="Add a personal message" optional>
                <Textarea
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  rows={2}
                  maxLength={500}
                  placeholder="A short, friendly line added to the email"
                  density="compact"
                  className="h-auto py-2"
                />
              </Field>
            ) : null}
          </div>

          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant={to === 'cancelled' ? 'danger' : 'primary'}
              disabled={pending}
              leadingIcon={pending ? <Spinner /> : undefined}
            >
              {title}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CorrectionDialog({ order, onClose }: { order: AdminOrder; onClose: () => void }) {
  const [to, setTo] = useState<OrderStatus>(order.status);
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const local: Record<string, string> = {};
    if (to === order.status) local.to = 'Choose a different status';
    if (note.trim().length < 5) local.note = 'Explain what is being corrected';
    setErrors(local);
    setFormError(null);
    if (Object.keys(local).length > 0) return;
    startTransition(async () => {
      const result = await correctOrderStatus(order.orderNumber, {
        to,
        expectedVersion: order.version,
        note,
      });
      if (result.ok) {
        notify.success(
          `${order.orderNumber} corrected to ${ORDER_STATUS_LABELS[to].toLowerCase()}`,
        );
        onClose();
      } else {
        setErrors(result.fieldErrors ?? {});
        setFormError(result.error ?? null);
      }
    });
  };

  return (
    <Dialog open onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent size="md">
        <DialogTitle>Correct the status</DialogTitle>
        <DialogDescription>
          For fixing a mistake only. Stock and emails are not changed, and the correction is logged.
        </DialogDescription>
        <form onSubmit={submit} className="mt-5 flex flex-col gap-5" noValidate>
          {formError ? <Alert tone="error">{formError}</Alert> : null}
          <Field id="correct-to" label="Set status to" error={errors.to} required>
            <Select
              value={to}
              onChange={(e) => setTo(e.target.value as OrderStatus)}
              density="compact"
            >
              {ORDER_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {ORDER_STATUS_LABELS[status]}
                  {status === order.status ? ' (current)' : ''}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="correct-note" label="What went wrong?" error={errors.note} required>
            <Textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              maxLength={1000}
              density="compact"
              className="h-auto py-2"
            />
          </Field>
          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={pending}
              leadingIcon={pending ? <Spinner /> : undefined}
            >
              Save correction
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
