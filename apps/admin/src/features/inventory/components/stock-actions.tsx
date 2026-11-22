'use client';

import {
  INVENTORY_REASON_LABELS,
  type InventoryItem,
  type InventoryMovement,
  type ManualAdjustmentReason,
} from '@mm/contracts';
import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  Field,
  Input,
  RadioGroup,
  Spinner,
  Textarea,
  notify,
} from '@mm/ui';
import { formatDateTimePK } from '@mm/utils';
import { History, SlidersHorizontal } from 'lucide-react';
import { useEffect, useState, useTransition, type FormEvent } from 'react';
import { adjustStock, loadMovements } from '../server/actions';

const REASONS: Array<{ value: ManualAdjustmentReason; label: string; description: string }> = [
  { value: 'manual_restock', label: 'Restock', description: 'New units arrived from a supplier.' },
  {
    value: 'return_restock',
    label: 'Returned to stock',
    description: 'A returned item is back on the shelf in sellable condition.',
  },
  { value: 'damage', label: 'Damaged or lost', description: 'Units that can no longer be sold.' },
  {
    value: 'correction',
    label: 'Stock count',
    description: 'You counted the shelf; set the number you found.',
  },
];

/** "Adjust" and "History" for one variant row. */
export function StockActions({ item, canAdjust }: { item: InventoryItem; canAdjust: boolean }) {
  const [open, setOpen] = useState<'adjust' | 'history' | null>(null);
  const label = `${item.productTitle}${item.variantTitle === 'Default' ? '' : ` · ${item.variantTitle}`}`;
  return (
    <div className="flex flex-wrap justify-end gap-2">
      {canAdjust ? (
        <Button
          variant="secondary"
          size="sm"
          leadingIcon={<SlidersHorizontal />}
          aria-label={`Adjust stock for ${label}`}
          onClick={() => setOpen('adjust')}
        >
          Adjust
        </Button>
      ) : null}
      <Button
        variant="ghost"
        size="sm"
        leadingIcon={<History />}
        aria-label={`Stock history for ${label}`}
        onClick={() => setOpen('history')}
      >
        History
      </Button>
      {open === 'adjust' ? (
        <AdjustDialog item={item} label={label} onClose={() => setOpen(null)} />
      ) : null}
      {open === 'history' ? (
        <HistoryDialog item={item} label={label} onClose={() => setOpen(null)} />
      ) : null}
    </div>
  );
}

function AdjustDialog({
  item,
  label,
  onClose,
}: {
  item: InventoryItem;
  label: string;
  onClose: () => void;
}) {
  const [reason, setReason] = useState<ManualAdjustmentReason>('manual_restock');
  const [quantity, setQuantity] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const isCount = reason === 'correction';
  const amount = quantity.trim() === '' ? Number.NaN : Number(quantity);
  const delta = Number.isInteger(amount)
    ? isCount
      ? amount - item.stockOnHand
      : reason === 'damage'
        ? -amount
        : amount
    : Number.NaN;
  const after = item.stockOnHand + (Number.isNaN(delta) ? 0 : delta);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const local: Record<string, string> = {};
    if (!Number.isInteger(amount) || amount < 0) local.quantity = 'Enter a whole number';
    else if (!isCount && amount === 0) local.quantity = 'Enter how many units';
    else if (isCount && delta === 0)
      local.quantity = `That matches what's recorded (${item.stockOnHand})`;
    else if (after < 0) local.quantity = `Only ${item.stockOnHand} on hand`;
    if (note.trim().length < 3) local.note = 'Add a short note, e.g. the supplier or what happened';
    setErrors(local);
    setFormError(null);
    if (Object.keys(local).length > 0) return;

    startTransition(async () => {
      const result = await adjustStock(item.variantId, {
        reason,
        delta,
        note,
        // Counts must match what the person saw; restocks can safely add on top of new sales.
        ...(isCount ? { expectedStock: item.stockOnHand } : {}),
      });
      if (result.ok) {
        notify.success(`${item.sku} now has ${result.data.item.stockOnHand} on hand`);
        onClose();
      } else {
        setErrors({
          ...(result.fieldErrors?.delta ? { quantity: result.fieldErrors.delta } : {}),
          ...(result.fieldErrors?.note ? { note: result.fieldErrors.note } : {}),
        });
        setFormError(result.error ?? null);
      }
    });
  };

  return (
    <Dialog open onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent size="md">
        <DialogTitle>Adjust stock</DialogTitle>
        <DialogDescription>
          {label} · {item.sku} · {item.stockOnHand} on hand now
        </DialogDescription>
        <form onSubmit={submit} className="mt-5 flex flex-col gap-5" noValidate>
          {formError ? <Alert tone="error">{formError}</Alert> : null}
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-small font-medium text-ink">What happened?</legend>
            <RadioGroup
              value={reason}
              onValueChange={(value) => {
                setReason(value as ManualAdjustmentReason);
                setErrors({});
              }}
              options={REASONS}
            />
          </fieldset>
          <Field
            id="adjust-quantity"
            label={
              isCount
                ? 'Counted on the shelf'
                : reason === 'damage'
                  ? 'Units to remove'
                  : 'Units to add'
            }
            error={errors.quantity}
            hint={
              Number.isNaN(delta) || errors.quantity
                ? undefined
                : `${item.stockOnHand} → ${after} on hand (${delta > 0 ? '+' : ''}${delta})`
            }
            required
          >
            <Input
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              inputMode="numeric"
              autoFocus
              density="compact"
            />
          </Field>
          <Field id="adjust-note" label="Note" error={errors.note} required>
            <Textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              maxLength={300}
              placeholder="e.g. HHC delivery, invoice 1042"
              density="compact"
              className="h-auto py-2"
            />
          </Field>
          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={pending} loadingLabel="Saving">
              Save adjustment
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function HistoryDialog({
  item,
  label,
  onClose,
}: {
  item: InventoryItem;
  label: string;
  onClose: () => void;
}) {
  const [movements, setMovements] = useState<InventoryMovement[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [pending, startTransition] = useTransition();

  const load = (from?: string) =>
    startTransition(async () => {
      const result = await loadMovements(item.variantId, from);
      if (!result.ok) {
        setError(result.error ?? 'Could not load the history.');
        return;
      }
      setMovements((current) => (from ? [...current, ...result.data.data] : result.data.data));
      setCursor(result.data.meta.nextCursor);
      setLoaded(true);
    });

  useEffect(() => {
    load();
    // Load once when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Dialog open onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent size="md">
        <DialogTitle>Stock history</DialogTitle>
        <DialogDescription>
          {label} · {item.sku} · {item.stockOnHand} on hand
        </DialogDescription>
        <div className="mt-5 flex flex-col gap-3" aria-busy={pending}>
          {error ? <Alert tone="error">{error}</Alert> : null}
          {!loaded && pending ? (
            <p className="flex items-center gap-2 text-small text-ink-muted">
              <Spinner /> Loading…
            </p>
          ) : null}
          {loaded && movements.length === 0 ? (
            <p className="text-small text-ink-muted">No stock changes yet.</p>
          ) : null}
          <ol className="flex flex-col divide-y divide-line">
            {movements.map((movement) => (
              <li key={movement.id} className="flex items-start justify-between gap-4 py-3">
                <div className="min-w-0">
                  <p className="font-medium text-ink">{INVENTORY_REASON_LABELS[movement.reason]}</p>
                  <p className="text-caption text-ink-muted">
                    {formatDateTimePK(new Date(movement.createdAt))}
                    {movement.actor.type === 'admin'
                      ? ` · ${movement.actor.name ?? 'Former staff member'}`
                      : movement.actor.type === 'customer'
                        ? ' · Customer'
                        : ' · System'}
                  </p>
                  {movement.note ? (
                    <p className="mt-1 text-small break-words text-ink">{movement.note}</p>
                  ) : null}
                </div>
                <div className="shrink-0 text-right tabular-nums">
                  <p
                    className={
                      movement.delta > 0
                        ? 'font-semibold text-success'
                        : 'font-semibold text-danger'
                    }
                  >
                    {movement.delta > 0 ? `+${movement.delta}` : `−${Math.abs(movement.delta)}`}
                  </p>
                  <p className="text-caption text-ink-muted">{movement.stockAfter} after</p>
                </div>
              </li>
            ))}
          </ol>
          {cursor ? (
            <Button variant="secondary" loading={pending} onClick={() => load(cursor)}>
              Show older changes
            </Button>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
