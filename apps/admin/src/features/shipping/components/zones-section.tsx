'use client';

import type { AdminShippingZone } from '@mm/contracts';
import {
  Alert,
  Button,
  ConfirmDialog,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Field,
  FormErrorSummary,
  Input,
  Switch,
  notify,
} from '@mm/ui';
import { StatusPill } from '@mm/ui/server';
import { formatPKR } from '@mm/utils';
import { MapPin, Plus } from 'lucide-react';
import { useState, useTransition, type FormEvent } from 'react';
import type { ActionResult } from '@/lib/action-result';
import { deleteZone, saveZone } from '../server/actions';

/** "Rs 200 · 2–4 days · Free over Rs 3,000" */
export function rateSummary(rate: AdminShippingZone['rate']): string {
  if (!rate) return 'No rate set';
  return [
    rate.feeMinor === 0 ? 'Free delivery' : formatPKR(rate.feeMinor),
    rate.etaMinDays === rate.etaMaxDays
      ? `${rate.etaMinDays} ${rate.etaMinDays === 1 ? 'day' : 'days'}`
      : `${rate.etaMinDays}–${rate.etaMaxDays} days`,
    rate.freeOverMinor ? `Free over ${formatPKR(rate.freeOverMinor)}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/**
 * Delivery zones (docs/PLAN.md §5.5 Shipping): each groups cities that share a fee and delivery
 * time. A zone delivers only once its rate is switched on, so prices can be set up first.
 */
export function ZonesSection({ zones }: { zones: AdminShippingZone[] }) {
  const [editing, setEditing] = useState<AdminShippingZone | 'new' | null>(null);
  return (
    <section aria-labelledby="zones-title" className="rounded-lg border border-line bg-surface">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line p-5">
        <div>
          <h2 id="zones-title" className="text-h3 font-semibold text-ink">
            Delivery zones
          </h2>
          <p className="mt-1 max-w-prose text-small text-ink-muted">
            Cities in a zone share one delivery fee and time. Customers can only check out in zones
            that are switched on.
          </p>
        </div>
        <Button variant="secondary" leadingIcon={<Plus />} onClick={() => setEditing('new')}>
          Add zone
        </Button>
      </div>

      <ul className="divide-y divide-line">
        {zones.map((zone) => (
          <li key={zone.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-4">
            <div className="min-w-0 flex-1 basis-full sm:basis-0">
              <p className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-ink">{zone.name}</span>
                <StatusPill tone={zone.rate?.isActive ? 'success' : 'neutral'}>
                  {zone.rate?.isActive ? 'Delivering' : 'Off'}
                </StatusPill>
              </p>
              {zone.description ? (
                <p className="mt-0.5 text-small text-ink-muted">{zone.description}</p>
              ) : null}
              <p className="mt-1 text-small text-ink">{rateSummary(zone.rate)}</p>
            </div>
            <span className="flex items-center gap-1.5 text-small text-ink-muted">
              <MapPin aria-hidden className="size-4" />
              {zone.cityCount} {zone.cityCount === 1 ? 'city' : 'cities'}
            </span>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setEditing(zone)}
              aria-label={`Edit ${zone.name}`}
              className="ml-auto"
            >
              Edit
            </Button>
          </li>
        ))}
      </ul>
      {zones.length === 0 ? (
        <p className="px-5 py-6 text-small text-ink-muted">
          No zones yet. Add one, then put cities in it.
        </p>
      ) : null}

      {editing ? (
        <ZoneEditor zone={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />
      ) : null}
    </section>
  );
}

const rupeesText = (minor: number | null | undefined) =>
  minor === null || minor === undefined ? '' : String(minor / 100);

/** Whole rupees typed by staff, as paisa; NaN when it isn't a whole number. */
const toMinor = (text: string) => (/^\d{1,8}$/.test(text.trim()) ? Number(text.trim()) * 100 : NaN);
const toDays = (text: string) => (/^\d{1,2}$/.test(text.trim()) ? Number(text.trim()) : NaN);

function ZoneEditor({ zone, onClose }: { zone: AdminShippingZone | null; onClose: () => void }) {
  const [name, setName] = useState(zone?.name ?? '');
  const [description, setDescription] = useState(zone?.description ?? '');
  const [fee, setFee] = useState(rupeesText(zone?.rate?.feeMinor));
  const [freeOver, setFreeOver] = useState(rupeesText(zone?.rate?.freeOverMinor));
  const [etaMin, setEtaMin] = useState(zone?.rate ? String(zone.rate.etaMinDays) : '');
  const [etaMax, setEtaMax] = useState(zone?.rate ? String(zone.rate.etaMaxDays) : '');
  const [active, setActive] = useState(zone?.rate?.isActive ?? false);
  const [result, setResult] = useState<Extract<ActionResult, { ok: false }> | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pending, startTransition] = useTransition();

  const errors = result?.fieldErrors ?? {};
  const fieldId: Record<string, string> = {
    name: 'zone-name',
    description: 'zone-description',
    'rate.feeMinor': 'zone-fee',
    'rate.freeOverMinor': 'zone-free-over',
    'rate.etaMinDays': 'zone-eta-min',
    'rate.etaMaxDays': 'zone-eta-max',
  };
  const summary = Object.entries(errors).map(([path, message]) => ({
    fieldId: fieldId[path] ?? 'zone-name',
    message,
  }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const local: Record<string, string> = {};
    if (Number.isNaN(toMinor(fee))) local['rate.feeMinor'] = 'Use whole rupees, like 200 (or 0).';
    if (freeOver.trim() && Number.isNaN(toMinor(freeOver))) {
      local['rate.freeOverMinor'] = 'Use whole rupees, like 3000, or leave it empty.';
    }
    if (Number.isNaN(toDays(etaMin))) local['rate.etaMinDays'] = 'Enter a number of days.';
    if (Number.isNaN(toDays(etaMax))) local['rate.etaMaxDays'] = 'Enter a number of days.';
    if (Object.keys(local).length > 0) {
      setResult({ ok: false, fieldErrors: local });
      return;
    }
    startTransition(async () => {
      const outcome = await saveZone(zone?.id ?? null, {
        name,
        description,
        rate: {
          feeMinor: toMinor(fee),
          freeOverMinor: freeOver.trim() ? toMinor(freeOver) : null,
          etaMinDays: toDays(etaMin),
          etaMaxDays: toDays(etaMax),
          isActive: active,
        },
      });
      if (outcome.ok) {
        notify.success(
          `${outcome.data.name} saved${outcome.data.rate?.isActive ? ': delivering' : ''}.`,
        );
        onClose();
      } else setResult(outcome);
    });
  };

  const remove = () =>
    startTransition(async () => {
      const outcome = await deleteZone(zone!.id);
      setConfirmDelete(false);
      if (outcome.ok) {
        notify.success(`${zone!.name} deleted`);
        onClose();
      } else notify.error(outcome.error ?? 'Could not delete the zone.');
    });

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent size="md">
        <DialogTitle>{zone ? `Edit ${zone.name}` : 'New delivery zone'}</DialogTitle>
        <DialogDescription>
          Fees are in rupees. Enter 0 for free delivery to the whole zone.
        </DialogDescription>
        <form onSubmit={submit} className="mt-5 flex flex-col gap-4" noValidate>
          <FormErrorSummary errors={summary} focusKey={result} />
          {result?.error ? <Alert tone="error">{result.error}</Alert> : null}
          <Field id="zone-name" label="Name" error={errors.name} required>
            <Input value={name} onChange={(event) => setName(event.target.value)} />
          </Field>
          <Field id="zone-description" label="Description" optional error={errors.description}>
            <Input
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Large cities with the fastest couriers"
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="zone-fee" label="Delivery fee (Rs)" error={errors['rate.feeMinor']} required>
              <Input
                inputMode="numeric"
                value={fee}
                onChange={(event) => setFee(event.target.value)}
              />
            </Field>
            <Field
              id="zone-free-over"
              label="Free delivery over (Rs)"
              optional
              hint="Leave empty for no free delivery."
              error={errors['rate.freeOverMinor']}
            >
              <Input
                inputMode="numeric"
                value={freeOver}
                onChange={(event) => setFreeOver(event.target.value)}
              />
            </Field>
          </div>
          <fieldset>
            <legend className="text-small font-medium text-ink">
              Delivery time (working days)
            </legend>
            <div className="mt-1.5 grid grid-cols-2 gap-4">
              <Field id="zone-eta-min" label="Earliest" error={errors['rate.etaMinDays']}>
                <Input
                  inputMode="numeric"
                  value={etaMin}
                  onChange={(event) => setEtaMin(event.target.value)}
                />
              </Field>
              <Field id="zone-eta-max" label="Latest" error={errors['rate.etaMaxDays']}>
                <Input
                  inputMode="numeric"
                  value={etaMax}
                  onChange={(event) => setEtaMax(event.target.value)}
                />
              </Field>
            </div>
          </fieldset>
          <Switch
            id="zone-active"
            label="Deliver to this zone"
            description={
              active
                ? 'Customers in these cities can check out and see this fee.'
                : 'Off: product pages say the fee is confirmed at checkout, and checkout is closed here.'
            }
            checked={active}
            onCheckedChange={setActive}
          />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            {zone ? (
              <Button
                type="button"
                variant="ghost"
                className="text-danger"
                disabled={pending || zone.cityCount > 0}
                onClick={() => setConfirmDelete(true)}
              >
                Delete zone
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-3">
              <Button type="button" variant="secondary" onClick={onClose} disabled={pending}>
                Cancel
              </Button>
              <Button type="submit" loading={pending}>
                {zone ? 'Save zone' : 'Add zone'}
              </Button>
            </div>
          </div>
          {zone && zone.cityCount > 0 ? (
            <p className="text-meta text-ink-muted">
              To delete this zone, first move its {zone.cityCount}{' '}
              {zone.cityCount === 1 ? 'city' : 'cities'} to another zone.
            </p>
          ) : null}
        </form>
        {zone ? (
          <ConfirmDialog
            open={confirmDelete}
            onOpenChange={setConfirmDelete}
            title={`Delete ${zone.name}?`}
            description="Its rate goes with it. This can't be undone."
            confirmLabel={`Delete ${zone.name}`}
            tone="danger"
            loading={pending}
            onConfirm={remove}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
