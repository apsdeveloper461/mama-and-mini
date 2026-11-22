'use client';

import type { AdminShipping, AdminShippingCity } from '@mm/contracts';
import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Field,
  FormErrorSummary,
  Input,
  Select,
  Switch,
  notify,
} from '@mm/ui';
import { Plus, Search } from 'lucide-react';
import { useMemo, useState, useTransition, type FormEvent } from 'react';
import type { ActionResult } from '@/lib/action-result';
import { addCity, updateCity } from '../server/actions';

const NO_ZONE = 'none';
const fieldClass =
  'h-10 min-w-0 rounded-md border border-line-input bg-surface px-3 text-small text-ink focus:border-ink focus:outline-none';

/**
 * Every city customers can choose at checkout (docs/PLAN.md §6.2): its province, its delivery zone
 * and whether the store delivers there. Changes save straight away.
 */
export function CitiesSection({ shipping }: { shipping: AdminShipping }) {
  const [query, setQuery] = useState('');
  const [region, setRegion] = useState('');
  const [zone, setZone] = useState('');
  const [adding, setAdding] = useState(false);

  const regionName = useMemo(
    () => new Map(shipping.regions.map((r) => [r.id, r.name])),
    [shipping.regions],
  );
  const shown = shipping.cities.filter(
    (city) =>
      (!query || city.name.toLowerCase().includes(query.trim().toLowerCase())) &&
      (!region || city.regionId === region) &&
      (!zone || (zone === NO_ZONE ? city.zoneId === null : city.zoneId === zone)),
  );
  const withoutZone = shipping.cities.filter((city) => city.isActive && !city.zoneId).length;

  return (
    <section aria-labelledby="cities-title" className="rounded-lg border border-line bg-surface">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line p-5">
        <div>
          <h2 id="cities-title" className="text-h3 font-semibold text-ink">
            Cities
          </h2>
          <p className="mt-1 max-w-prose text-small text-ink-muted">
            Customers pick from this list at checkout. A city needs a zone to be offered.
          </p>
        </div>
        <Button variant="secondary" leadingIcon={<Plus />} onClick={() => setAdding(true)}>
          Add city
        </Button>
      </div>

      {withoutZone > 0 ? (
        <Alert tone="info" className="mx-5 mt-4">
          {withoutZone} {withoutZone === 1 ? 'city has' : 'cities have'} no zone, so customers
          can&apos;t choose {withoutZone === 1 ? 'it' : 'them'} yet.
        </Alert>
      ) : null}

      <div className="flex flex-wrap items-center gap-2 px-5 pt-4" role="search">
        <label className="relative min-w-0 flex-1 basis-48">
          <span className="sr-only">Find a city</span>
          <Search
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-muted"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Find a city"
            className={`${fieldClass} w-full pl-9`}
          />
        </label>
        <label>
          <span className="sr-only">Province</span>
          <select
            value={region}
            onChange={(event) => setRegion(event.target.value)}
            className={fieldClass}
          >
            <option value="">All provinces</option>
            {shipping.regions.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="sr-only">Zone</span>
          <select
            value={zone}
            onChange={(event) => setZone(event.target.value)}
            className={fieldClass}
          >
            <option value="">All zones</option>
            {shipping.zones.map((z) => (
              <option key={z.id} value={z.id}>
                {z.name}
              </option>
            ))}
            <option value={NO_ZONE}>No zone</option>
          </select>
        </label>
      </div>
      <p className="px-5 pt-3 text-small text-ink-muted" aria-live="polite">
        {shown.length === shipping.cities.length
          ? `${shipping.cities.length} cities`
          : `${shown.length} of ${shipping.cities.length} cities`}
      </p>

      <ul className="mt-2 divide-y divide-line border-t border-line">
        {shown.map((city) => (
          <CityRow
            key={city.id}
            city={city}
            province={regionName.get(city.regionId) ?? ''}
            zones={shipping.zones}
          />
        ))}
      </ul>
      {shown.length === 0 ? (
        <p className="px-5 py-6 text-small text-ink-muted">No cities match. Try another search.</p>
      ) : null}

      {adding ? <AddCity shipping={shipping} onClose={() => setAdding(false)} /> : null}
    </section>
  );
}

function CityRow({
  city,
  province,
  zones,
}: {
  city: AdminShippingCity;
  province: string;
  zones: AdminShipping['zones'];
}) {
  const [pending, startTransition] = useTransition();
  const save = (change: Parameters<typeof updateCity>[1], done: string) =>
    startTransition(async () => {
      const outcome = await updateCity(city.id, change);
      if (outcome.ok) notify.success(done);
      else notify.error(outcome.error ?? `Could not update ${city.name}.`);
    });

  return (
    <li
      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-5 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,14rem)_auto]"
      aria-busy={pending}
    >
      <div className="min-w-0">
        <p className="font-medium text-ink">{city.name}</p>
        <p className="text-meta text-ink-muted">{province}</p>
      </div>
      <label className="order-last col-span-2 sm:order-none sm:col-span-1">
        <span className="sr-only">Zone for {city.name}</span>
        <select
          value={city.zoneId ?? NO_ZONE}
          disabled={pending}
          onChange={(event) => {
            const zoneId = event.target.value === NO_ZONE ? null : event.target.value;
            const name = zones.find((z) => z.id === zoneId)?.name;
            save(
              { zoneId },
              name ? `${city.name} moved to ${name}` : `${city.name} has no zone now`,
            );
          }}
          className={`${fieldClass} w-full`}
        >
          {zones.map((z) => (
            <option key={z.id} value={z.id}>
              {z.name}
            </option>
          ))}
          <option value={NO_ZONE}>No zone (not offered)</option>
        </select>
      </label>
      <Switch
        id={`city-active-${city.id}`}
        label={<span className="sr-only">Deliver to {city.name}</span>}
        checked={city.isActive}
        disabled={pending}
        onCheckedChange={(isActive) =>
          save(
            { isActive },
            isActive ? `Delivering to ${city.name} again` : `Stopped delivering to ${city.name}`,
          )
        }
      />
    </li>
  );
}

function AddCity({ shipping, onClose }: { shipping: AdminShipping; onClose: () => void }) {
  const [name, setName] = useState('');
  const [regionId, setRegionId] = useState('');
  const [zoneId, setZoneId] = useState(shipping.zones[0]?.id ?? '');
  const [result, setResult] = useState<Extract<ActionResult, { ok: false }> | null>(null);
  const [pending, startTransition] = useTransition();
  const errors = result?.fieldErrors ?? {};
  const summary = Object.entries(errors).map(([path, message]) => ({
    fieldId: `city-${path}`,
    message,
  }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    startTransition(async () => {
      const outcome = await addCity({ name, regionId, zoneId: zoneId || null });
      if (outcome.ok) {
        notify.success(`${outcome.data.name} added`);
        onClose();
      } else setResult(outcome);
    });
  };

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent>
        <DialogTitle>Add a city</DialogTitle>
        <DialogDescription>
          It is offered at checkout as soon as its zone delivers.
        </DialogDescription>
        <form onSubmit={submit} className="mt-5 flex flex-col gap-4" noValidate>
          <FormErrorSummary errors={summary} focusKey={result} />
          {result?.error ? <Alert tone="error">{result.error}</Alert> : null}
          <Field id="city-name" label="City" error={errors.name} required>
            <Input value={name} onChange={(event) => setName(event.target.value)} />
          </Field>
          <Field id="city-regionId" label="Province" error={errors.regionId} required>
            <Select value={regionId} onChange={(event) => setRegionId(event.target.value)}>
              <option value="">Choose a province</option>
              {shipping.regions.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="city-zoneId" label="Delivery zone" error={errors.zoneId}>
            <Select value={zoneId} onChange={(event) => setZoneId(event.target.value)}>
              {shipping.zones.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.name}
                </option>
              ))}
              <option value="">No zone yet</option>
            </Select>
          </Field>
          <div className="mt-2 flex justify-end gap-3">
            <Button type="button" variant="secondary" onClick={onClose} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" loading={pending}>
              Add city
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
