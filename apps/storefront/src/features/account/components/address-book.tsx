'use client';

import { ADDRESSES_MAX, type MyAddress, type StoreCity } from '@mm/contracts';
import {
  Alert,
  Button,
  Checkbox,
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
  notify,
} from '@mm/ui';
import { landmarkLine } from '@mm/utils';
import { MapPin, Pencil, Plus, Star, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition, type FormEvent } from 'react';
import { deleteMyAddress, makeMyDefaultAddress, saveMyAddress } from '../server/account-actions';

type Prefill = { name: string; phone: string };

/** Saved addresses as cards, with add/edit in a dialog (docs/PLAN.md §5.4 Account). */
export function AddressBook({
  addresses,
  cities,
  prefill,
}: {
  addresses: MyAddress[];
  cities: StoreCity[];
  prefill: Prefill;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<MyAddress | 'new' | null>(null);
  const [deleting, setDeleting] = useState<MyAddress | null>(null);
  const [pending, startTransition] = useTransition();

  const run = (
    action: () => Promise<{ ok: boolean; error?: string; signedOut?: boolean }>,
    done: string,
  ) =>
    startTransition(async () => {
      const result = await action();
      if (result.ok) {
        notify.success(done);
        setDeleting(null);
        router.refresh();
      } else if (result.signedOut) {
        router.push('/account/login?next=/account/addresses');
      } else {
        notify.error(result.error ?? 'Something went wrong. Please try again.');
      }
    });

  return (
    <div className="flex flex-col gap-4">
      {addresses.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line-strong bg-surface p-8 text-center">
          <MapPin aria-hidden className="mx-auto size-8 text-ink-subtle" />
          <p className="mt-3 font-semibold text-ink">No saved addresses yet</p>
          <p className="mt-1 text-small text-ink-muted">
            Save home, work or a family member&apos;s address to check out faster.
          </p>
        </div>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {addresses.map((address) => (
            <li
              key={address.id}
              className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <p className="font-semibold text-ink">{address.label || address.fullName}</p>
                {address.isDefault ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-mini px-2.5 py-1 text-meta font-semibold text-ink">
                    <Star aria-hidden className="size-3.5" /> Default
                  </span>
                ) : null}
              </div>
              <address className="text-small leading-relaxed text-ink not-italic">
                {address.label ? (
                  <>
                    {address.fullName}
                    <br />
                  </>
                ) : null}
                {address.line1}, {address.area}
                {address.landmark ? (
                  <>
                    <br />
                    {landmarkLine(address.landmark)}
                  </>
                ) : null}
                <br />
                {address.city}
                {address.postalCode ? ` ${address.postalCode}` : ''}, {address.region}
                <br />
                {address.phone}
              </address>
              {!address.deliverable ? (
                <Alert tone="info">We don&apos;t deliver to {address.city} right now.</Alert>
              ) : null}
              <div className="mt-auto flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  leadingIcon={<Pencil />}
                  onClick={() => setEditing(address)}
                  aria-label={`Edit ${address.label || address.line1}`}
                >
                  Edit
                </Button>
                {!address.isDefault ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={pending}
                    onClick={() =>
                      run(() => makeMyDefaultAddress(address.id), 'Default address updated')
                    }
                  >
                    Make default
                  </Button>
                ) : null}
                <Button
                  variant="ghost"
                  size="sm"
                  leadingIcon={<Trash2 />}
                  onClick={() => setDeleting(address)}
                  aria-label={`Delete ${address.label || address.line1}`}
                >
                  Delete
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {addresses.length < ADDRESSES_MAX ? (
        <Button
          variant="secondary"
          leadingIcon={<Plus />}
          className="self-start"
          onClick={() => setEditing('new')}
        >
          Add an address
        </Button>
      ) : (
        <p className="text-small text-ink-muted">
          You have saved {ADDRESSES_MAX} addresses, the most we keep. Delete one to add another.
        </p>
      )}

      {editing ? (
        <AddressDialog
          address={editing === 'new' ? null : editing}
          cities={cities}
          prefill={prefill}
          makeDefault={addresses.length === 0}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            router.refresh();
          }}
        />
      ) : null}

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => (open ? undefined : setDeleting(null))}
        title="Delete this address?"
        description={deleting ? `${deleting.line1}, ${deleting.area}, ${deleting.city}` : undefined}
        confirmLabel="Delete address"
        cancelLabel="Keep it"
        tone="danger"
        loading={pending}
        onConfirm={() => deleting && run(() => deleteMyAddress(deleting.id), 'Address deleted')}
      />
    </div>
  );
}

function AddressDialog({
  address,
  cities,
  prefill,
  makeDefault,
  onClose,
  onSaved,
}: {
  address: MyAddress | null;
  cities: StoreCity[];
  prefill: Prefill;
  makeDefault: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const router = useRouter();
  const regions = useMemo(
    () => [...new Set(cities.map((city) => city.region))].sort((a, b) => a.localeCompare(b)),
    [cities],
  );
  const [form, setForm] = useState({
    label: address?.label ?? '',
    fullName: address?.fullName ?? prefill.name,
    phone: address?.phone ?? prefill.phone,
    region: address?.region ?? '',
    cityId: address?.cityId ?? '',
    area: address?.area ?? '',
    line1: address?.line1 ?? '',
    landmark: address?.landmark ?? '',
    postalCode: address?.postalCode ?? '',
    isDefault: address?.isDefault ?? makeDefault,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const set = (key: keyof typeof form) => (value: string | boolean) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => {
      if (!(key in current)) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    startTransition(async () => {
      const result = await saveMyAddress(address?.id ?? null, {
        label: form.label,
        fullName: form.fullName,
        phone: form.phone,
        cityId: form.cityId,
        area: form.area,
        line1: form.line1,
        landmark: form.landmark,
        postalCode: form.postalCode,
        isDefault: form.isDefault,
      });
      if (result.ok) {
        notify.success(address ? 'Address updated' : 'Address saved');
        onSaved();
      } else if (result.signedOut) {
        router.push('/account/login?next=/account/addresses');
      } else {
        setErrors(result.fieldErrors ?? {});
        setFormError(result.error ?? null);
      }
    });
  };

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent size="md">
        <DialogTitle>{address ? 'Edit address' : 'Add an address'}</DialogTitle>
        <DialogDescription>We deliver across Pakistan to the cities listed.</DialogDescription>
        <form onSubmit={submit} className="mt-5 grid gap-4 sm:grid-cols-2" noValidate>
          {formError ? (
            <Alert tone="error" className="sm:col-span-2">
              {formError}
            </Alert>
          ) : null}
          <Field
            id="addr-label"
            label="Label"
            hint="e.g. Home, Office, Ammi's house"
            error={errors.label}
            optional
            className="sm:col-span-2"
          >
            <Input
              value={form.label}
              onChange={(e) => set('label')(e.target.value)}
              maxLength={30}
            />
          </Field>
          <Field id="addr-name" label="Full name" error={errors.fullName} required>
            <Input
              value={form.fullName}
              onChange={(e) => set('fullName')(e.target.value)}
              autoComplete="name"
            />
          </Field>
          <Field id="addr-phone" label="Mobile number" error={errors.phone} required>
            <PhoneInputPK value={form.phone} onChange={(e) => set('phone')(e.target.value)} />
          </Field>
          <Field id="addr-region" label="Province" required>
            <Select
              value={form.region}
              onChange={(e) => {
                set('region')(e.target.value);
                set('cityId')('');
              }}
              autoComplete="address-level1"
            >
              <option value="">Choose a province</option>
              {regions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="addr-city" label="City" error={errors.cityId} required>
            <Select
              value={form.cityId}
              onChange={(e) => set('cityId')(e.target.value)}
              disabled={!form.region}
              autoComplete="address-level2"
            >
              <option value="">{form.region ? 'Choose a city' : 'Choose a province first'}</option>
              {cities
                .filter((city) => city.region === form.region)
                .map((city) => (
                  <option key={city.id} value={city.id}>
                    {city.name}
                  </option>
                ))}
            </Select>
          </Field>
          <Field id="addr-area" label="Area or neighbourhood" error={errors.area} required>
            <Input
              value={form.area}
              onChange={(e) => set('area')(e.target.value)}
              autoComplete="address-level3"
            />
          </Field>
          <Field id="addr-line1" label="House and street" error={errors.line1} required>
            <Input
              value={form.line1}
              onChange={(e) => set('line1')(e.target.value)}
              autoComplete="address-line1"
            />
          </Field>
          <Field id="addr-landmark" label="Nearest landmark" error={errors.landmark} optional>
            <Input value={form.landmark} onChange={(e) => set('landmark')(e.target.value)} />
          </Field>
          <Field id="addr-postal" label="Postal code" error={errors.postalCode} optional>
            <Input
              value={form.postalCode}
              onChange={(e) => set('postalCode')(e.target.value)}
              inputMode="numeric"
              maxLength={5}
              autoComplete="postal-code"
            />
          </Field>
          {!address?.isDefault ? (
            <Checkbox
              className="sm:col-span-2"
              checked={form.isDefault}
              onCheckedChange={(checked) => set('isDefault')(checked === true)}
              label="Use this address by default at checkout"
            />
          ) : null}
          <DialogFooter className="sm:col-span-2">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={pending}>
              {address ? 'Save changes' : 'Save address'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
