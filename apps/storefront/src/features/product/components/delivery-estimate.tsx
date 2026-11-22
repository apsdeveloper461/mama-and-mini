'use client';

import type { StoreCity, StoreDeliveryEstimate } from '@mm/contracts';
import { formatPKR } from '@mm/utils';
import { Truck } from 'lucide-react';
import { useEffect, useId, useState, useSyncExternalStore } from 'react';
import { deliveryEstimate } from '../server/actions';

const STORAGE_KEY = 'mm-city';

function readStoredCity(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('storage', onChange);
  return () => window.removeEventListener('storage', onChange);
}

/**
 * "Delivery to Lahore: 2–4 days · Rs 200 · Free over Rs 3,000" (docs/PLAN.md §5.4). The city is
 * remembered on this device. Until the store confirms a rate for an area it says so honestly
 * instead of guessing a fee.
 */
export function DeliveryEstimate({ cities }: { cities: StoreCity[] }) {
  const id = useId().replace(/:/g, '');
  const stored = useSyncExternalStore(subscribe, readStoredCity, () => null);
  const [picked, setPicked] = useState<string | null>(null);
  const cityId = picked ?? (cities.some((city) => city.id === stored) ? stored : null);
  const [estimate, setEstimate] = useState<StoreDeliveryEstimate | null>(null);
  const [failedFor, setFailedFor] = useState<string | null>(null);

  useEffect(() => {
    if (!cityId) return;
    let current = true;
    void deliveryEstimate(cityId)
      .catch(() => null)
      .then((result) => {
        if (!current) return;
        if (result) setEstimate(result);
        else setFailedFor(cityId);
      });
    return () => {
      current = false;
    };
  }, [cityId]);

  if (cities.length === 0) return null;
  const shown = estimate && estimate.city.id === cityId ? estimate : null;
  const failed = failedFor === cityId && !shown;

  return (
    <section
      aria-labelledby={`${id}-title`}
      className="rounded-lg border border-line bg-surface p-4"
    >
      <h2 id={`${id}-title`} className="flex items-center gap-2 text-small font-semibold text-ink">
        <Truck aria-hidden className="size-5 text-success" />
        Delivery
      </h2>
      <label htmlFor={`${id}-city`} className="mt-3 block text-meta text-ink-muted">
        Deliver to
      </label>
      <select
        id={`${id}-city`}
        value={cityId ?? ''}
        onChange={(event) => {
          const next = event.target.value || null;
          setPicked(next);
          try {
            if (next) window.localStorage.setItem(STORAGE_KEY, next);
          } catch {
            // Remembered for this visit only.
          }
        }}
        className="mt-1 h-11 w-full rounded-md border border-line-input bg-surface px-3 text-body text-ink focus:border-ink focus:outline-none"
      >
        <option value="">Choose your city</option>
        {cities.map((city) => (
          <option key={city.id} value={city.id}>
            {city.name}
          </option>
        ))}
      </select>
      <p className="mt-3 text-small text-ink" aria-live="polite">
        {!cityId
          ? 'Choose your city to see delivery time and cost.'
          : failed
            ? "We couldn't check delivery just now. The fee and time are shown at checkout."
            : !shown
              ? 'Checking delivery…'
              : shown.available
                ? [
                    `Delivery to ${shown.city.name}: ${shown.etaMinDays}–${shown.etaMaxDays} days`,
                    formatPKR(shown.feeMinor ?? 0),
                    shown.freeOverMinor ? `Free over ${formatPKR(shown.freeOverMinor)}` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : `We deliver to ${shown.city.name}. The delivery fee and time are confirmed at checkout.`}
      </p>
    </section>
  );
}
