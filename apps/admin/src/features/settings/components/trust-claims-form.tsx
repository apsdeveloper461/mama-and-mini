'use client';

import {
  TRUST_CLAIMS,
  TRUST_CLAIM_KEYS,
  type TrustClaimKey,
  type TrustClaimsSetting,
} from '@mm/contracts';
import { Alert, Button, Switch, notify } from '@mm/ui';
import { useState, useTransition, type FormEvent } from 'react';
import { saveTrustClaims } from '../server/actions';

/**
 * The trust points the storefront may promise (docs/PLAN.md C10). Each switch explains what must be
 * true first, because a claim the business can't keep costs more trust than it earns.
 */
export function TrustClaimsForm({ initial }: { initial: TrustClaimsSetting }) {
  const [saved, setSaved] = useState(initial);
  const [claims, setClaims] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const changed = TRUST_CLAIM_KEYS.some((key) => claims[key] !== saved[key]);
  const enabledCount = TRUST_CLAIM_KEYS.filter((key) => claims[key]).length;

  const toggle = (key: TrustClaimKey, value: boolean) =>
    setClaims((current) => ({ ...current, [key]: value }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await saveTrustClaims(claims);
      if (result.ok) {
        setSaved(result.data);
        setClaims(result.data);
        notify.success('Trust claims saved. The store shows them within a minute.');
      } else {
        setError(result.error ?? 'Could not save the trust claims. Try again.');
      }
    });
  };

  return (
    <section
      aria-labelledby="trust-claims-title"
      className="rounded-lg border border-line bg-surface"
    >
      <form onSubmit={submit} noValidate>
        <div className="border-b border-line p-5">
          <h2 id="trust-claims-title" className="text-h3 font-semibold text-ink">
            Trust claims
          </h2>
          <p className="mt-1 max-w-prose text-small text-ink-muted">
            The promises under the homepage hero and next to every Add to cart button. Switch one on
            only when the business can keep it for every customer.
          </p>
        </div>

        <ul className="divide-y divide-line">
          {TRUST_CLAIM_KEYS.map((key) => (
            <li key={key} className="px-5 py-4">
              <Switch
                id={`claim-${key}`}
                label={TRUST_CLAIMS[key].title}
                description={`Only when: ${TRUST_CLAIMS[key].requirement}`}
                checked={claims[key]}
                onCheckedChange={(value) => toggle(key, value)}
                disabled={pending}
              />
            </li>
          ))}
        </ul>

        <div className="flex flex-col gap-3 border-t border-line p-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-small text-ink-muted" aria-live="polite">
            {enabledCount === 0
              ? 'No claims are shown in the store'
              : `${enabledCount} of ${TRUST_CLAIM_KEYS.length} shown in the store`}
            {changed ? ' after you save.' : '. No unsaved changes.'}
          </p>
          <div className="flex items-center gap-3">
            {changed ? (
              <Button
                type="button"
                variant="ghost"
                onClick={() => setClaims(saved)}
                disabled={pending}
              >
                Discard
              </Button>
            ) : null}
            <Button type="submit" loading={pending} disabled={!changed}>
              Save changes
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
