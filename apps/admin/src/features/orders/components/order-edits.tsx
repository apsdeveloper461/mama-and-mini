'use client';

import type { AdminOrder, StoreCity } from '@mm/contracts';
import {
  Alert,
  Button,
  ConfirmDialog,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  Field,
  Input,
  PhoneInputPK,
  Select,
  Spinner,
  Textarea,
  notify,
} from '@mm/ui';
import { formatPhonePK } from '@mm/utils';
import { Ban, Pencil } from 'lucide-react';
import { useEffect, useState, useTransition, type FormEvent } from 'react';
import {
  addOrderNote,
  loadDeliveryCities,
  setPhoneCodBlock,
  updateOrderAddress,
  updateOrderCourier,
} from '../server/actions';

/** Internal note on the timeline. */
export function NoteForm({ orderNumber }: { orderNumber: string }) {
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
      const result = await addOrderNote(orderNumber, note);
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
      <Field id="order-note" label="Add a note for the team" error={error ?? undefined} hideLabel>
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

export function EditAddressButton({ order }: { order: AdminOrder }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="ghost" size="sm" leadingIcon={<Pencil />} onClick={() => setOpen(true)}>
        Edit
      </Button>
      {open ? <AddressDialog order={order} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function AddressDialog({ order, onClose }: { order: AdminOrder; onClose: () => void }) {
  const a = order.address;
  const [cities, setCities] = useState<StoreCity[] | null>(null);
  const [form, setForm] = useState({
    fullName: a.fullName,
    phone: formatPhonePK(a.phoneE164),
    cityId: a.cityId ?? '',
    area: a.area,
    line1: a.line1,
    landmark: a.landmark ?? '',
    postalCode: a.postalCode ?? '',
    note: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let current = true;
    void loadDeliveryCities().then((result) => {
      if (!current) return;
      if (result.ok) setCities(result.data);
      else setFormError(result.error ?? 'Could not load the city list');
    });
    return () => {
      current = false;
    };
  }, []);

  const set = (key: keyof typeof form) => (value: string) =>
    setForm((current) => ({ ...current, [key]: value }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    startTransition(async () => {
      const result = await updateOrderAddress(order.orderNumber, {
        expectedVersion: order.version,
        ...form,
      });
      if (result.ok) {
        notify.success('Address updated');
        onClose();
      } else {
        setErrors(result.fieldErrors ?? {});
        setFormError(result.error ?? null);
      }
    });
  };

  const cityChanged = form.cityId !== (a.cityId ?? '');

  return (
    <Dialog open onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent size="md">
        <DialogTitle>Edit delivery address</DialogTitle>
        <DialogDescription>
          {order.orderNumber}. The delivery charge stays as ordered.
        </DialogDescription>
        <form onSubmit={submit} className="mt-5 grid gap-4 sm:grid-cols-2" noValidate>
          {formError ? (
            <Alert tone="error" className="sm:col-span-2">
              {formError}
            </Alert>
          ) : null}
          <Field id="addr-name" label="Name" error={errors.fullName} required>
            <Input
              value={form.fullName}
              onChange={(e) => set('fullName')(e.target.value)}
              density="compact"
            />
          </Field>
          <Field id="addr-phone" label="Mobile" error={errors.phone} required>
            <PhoneInputPK
              value={form.phone}
              onChange={(e) => set('phone')(e.target.value)}
              density="compact"
            />
          </Field>
          <Field
            id="addr-city"
            label="City"
            error={errors.cityId}
            hint={cityChanged ? 'Check the courier delivers there before shipping.' : undefined}
            required
            className="sm:col-span-2"
          >
            <Select
              value={form.cityId}
              onChange={(e) => set('cityId')(e.target.value)}
              disabled={!cities}
              density="compact"
            >
              {!cities ? <option value={form.cityId}>{a.city}</option> : null}
              {cities && !cities.some((city) => city.id === form.cityId) ? (
                <option value="">Choose the city</option>
              ) : null}
              {cities?.map((city) => (
                <option key={city.id} value={city.id}>
                  {city.name} · {city.region}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="addr-area" label="Area" error={errors.area} required>
            <Input
              value={form.area}
              onChange={(e) => set('area')(e.target.value)}
              density="compact"
            />
          </Field>
          <Field id="addr-line1" label="House and street" error={errors.line1} required>
            <Input
              value={form.line1}
              onChange={(e) => set('line1')(e.target.value)}
              density="compact"
            />
          </Field>
          <Field id="addr-landmark" label="Landmark" error={errors.landmark} optional>
            <Input
              value={form.landmark}
              onChange={(e) => set('landmark')(e.target.value)}
              density="compact"
            />
          </Field>
          <Field id="addr-postal" label="Postal code" error={errors.postalCode} optional>
            <Input
              value={form.postalCode}
              onChange={(e) => set('postalCode')(e.target.value)}
              inputMode="numeric"
              maxLength={5}
              density="compact"
            />
          </Field>
          <Field
            id="addr-note"
            label="Why it changed"
            error={errors.note}
            optional
            className="sm:col-span-2"
          >
            <Input
              value={form.note}
              onChange={(e) => set('note')(e.target.value)}
              placeholder="e.g. Customer gave a new address on the confirmation call"
              maxLength={300}
              density="compact"
            />
          </Field>
          <DialogFooter className="sm:col-span-2">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={pending}
              leadingIcon={pending ? <Spinner /> : undefined}
            >
              Save address
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EditCourierButton({ order }: { order: AdminOrder }) {
  const [open, setOpen] = useState(false);
  const [courierName, setCourierName] = useState(order.courier?.name ?? '');
  const [trackingNumber, setTrackingNumber] = useState(order.courier?.trackingNumber ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    startTransition(async () => {
      const result = await updateOrderCourier(order.orderNumber, {
        expectedVersion: order.version,
        courierName,
        trackingNumber,
      });
      if (result.ok) {
        notify.success('Courier details updated');
        setOpen(false);
      } else {
        setErrors(result.fieldErrors ?? {});
        setFormError(result.error ?? null);
      }
    });
  };

  return (
    <>
      <Button variant="ghost" size="sm" leadingIcon={<Pencil />} onClick={() => setOpen(true)}>
        Edit
      </Button>
      {open ? (
        <Dialog open onOpenChange={setOpen}>
          <DialogContent size="sm">
            <DialogTitle>Fix courier details</DialogTitle>
            <DialogDescription>For a mistyped courier or tracking number.</DialogDescription>
            <form onSubmit={submit} className="mt-5 flex flex-col gap-4" noValidate>
              {formError ? <Alert tone="error">{formError}</Alert> : null}
              <Field id="fix-courier" label="Courier" error={errors.courierName} required>
                <Input
                  value={courierName}
                  onChange={(e) => setCourierName(e.target.value)}
                  maxLength={60}
                  density="compact"
                />
              </Field>
              <Field
                id="fix-tracking"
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
              <DialogFooter>
                <Button variant="secondary" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={pending}
                  leadingIcon={pending ? <Spinner /> : undefined}
                >
                  Save
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}

/** Stop (or allow again) cash on delivery for a guest's phone number. */
export function PhoneCodBlockButton({
  orderNumber,
  blocked,
}: {
  orderNumber: string;
  blocked: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const confirm = () => {
    if (!blocked && reason.trim().length < 3) {
      setError('Add a short reason for the team');
      return;
    }
    startTransition(async () => {
      const result = await setPhoneCodBlock(orderNumber, {
        blocked: !blocked,
        ...(reason.trim() ? { reason } : {}),
      });
      if (result.ok) {
        notify.success(
          blocked ? 'Cash on delivery allowed again' : 'Number blocked from cash on delivery',
        );
        setOpen(false);
      } else {
        setError(result.fieldErrors?.reason ?? result.error ?? 'Something went wrong. Try again.');
      }
    });
  };

  return (
    <>
      <Button variant="ghost" size="sm" leadingIcon={<Ban />} onClick={() => setOpen(true)}>
        {blocked ? 'Allow cash on delivery again' : 'Block this number from COD'}
      </Button>
      {open ? (
        <ConfirmDialog
          open
          onOpenChange={setOpen}
          title={
            blocked ? 'Allow cash on delivery again?' : 'Block this number from cash on delivery?'
          }
          description={
            blocked
              ? 'Orders from this phone number will be accepted at checkout again.'
              : 'Checkout will refuse new orders from this phone number and suggest WhatsApp instead. Orders already placed are not changed.'
          }
          confirmLabel={blocked ? 'Allow again' : 'Block number'}
          tone={blocked ? 'default' : 'danger'}
          loading={pending}
          onConfirm={confirm}
        >
          <Field
            id="phone-block-reason"
            label="Reason (for the team)"
            required={!blocked}
            optional={blocked}
            error={error ?? undefined}
          >
            <Textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={2}
              maxLength={300}
              placeholder={blocked ? undefined : 'e.g. Refused 2 parcels, fake address'}
              density="compact"
              className="h-auto py-2"
            />
          </Field>
        </ConfirmDialog>
      ) : null}
    </>
  );
}
