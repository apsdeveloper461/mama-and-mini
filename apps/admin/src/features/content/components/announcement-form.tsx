'use client';

import type { AnnouncementSetting } from '@mm/contracts';
import { Alert, Button, Field, FormErrorSummary, Input, Switch, notify } from '@mm/ui';
import { useState, useTransition, type FormEvent } from 'react';
import type { ActionResult } from '@/lib/action-result';
import { saveAnnouncement } from '../server/actions';

const MAX_TEXT = 120;
type Value = Required<AnnouncementSetting>;

const same = (a: Value, b: Value) =>
  a.enabled === b.enabled && a.text === b.text && a.href === b.href;

/** The one-line bar above the storefront header: a short message and an optional link. */
export function AnnouncementForm({ initial }: { initial: Value }) {
  const [saved, setSaved] = useState(initial);
  const [value, setValue] = useState(initial);
  const [result, setResult] = useState<Extract<ActionResult, { ok: false }> | null>(null);
  const [pending, startTransition] = useTransition();

  const changed = !same(value, saved);
  const errors = result?.fieldErrors ?? {};
  const summary = Object.entries(errors).map(([path, message]) => ({
    fieldId: `announcement-${path}`,
    message,
  }));
  const update = (patch: Partial<Value>) => setValue((current) => ({ ...current, ...patch }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    startTransition(async () => {
      const outcome = await saveAnnouncement(value);
      if (outcome.ok) {
        const next = { ...value, ...outcome.data, href: outcome.data.href ?? '' };
        setSaved(next);
        setValue(next);
        setResult(null);
        notify.success(
          next.enabled
            ? 'Announcement saved. It appears in the store within a minute.'
            : 'Announcement bar switched off.',
        );
      } else setResult(outcome);
    });
  };

  return (
    <section
      aria-labelledby="announcement-title"
      className="rounded-lg border border-line bg-surface"
    >
      <form onSubmit={submit} noValidate>
        <div className="border-b border-line p-5">
          <h2 id="announcement-title" className="text-h3 font-semibold text-ink">
            Announcement bar
          </h2>
          <p className="mt-1 max-w-prose text-small text-ink-muted">
            One short line above the header on every page, such as a delivery offer or Eid timings.
            Customers can close it.
          </p>
        </div>

        <div className="flex flex-col gap-5 p-5">
          <FormErrorSummary errors={summary} focusKey={result} />
          <Switch
            id="announcement-enabled"
            label="Show the announcement bar"
            description={value.enabled ? 'Shown on every page.' : 'Hidden from customers.'}
            checked={value.enabled}
            onCheckedChange={(enabled) => update({ enabled })}
            disabled={pending}
          />
          <Field
            id="announcement-text"
            label="Message"
            error={errors.text}
            hint={`${value.text.length}/${MAX_TEXT} characters`}
            required={value.enabled}
          >
            <Input
              value={value.text}
              maxLength={MAX_TEXT}
              onChange={(event) => update({ text: event.target.value })}
              placeholder="Free delivery on orders over Rs 3,000"
              disabled={pending}
            />
          </Field>
          <Field
            id="announcement-href"
            label="Link"
            optional
            error={errors.href}
            hint="A page on this site, starting with /, for example /collections/under-rs-999."
          >
            <Input
              value={value.href}
              onChange={(event) => update({ href: event.target.value.trim() })}
              placeholder="/collections/under-rs-999"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              disabled={pending}
            />
          </Field>

          <div>
            <p className="text-small font-medium text-ink">Preview</p>
            {value.enabled && value.text.trim() ? (
              <div className="mt-2 rounded-md bg-ink px-4 py-2 text-center text-small text-inverse">
                {value.text.trim()}
                {value.href ? (
                  <span className="ml-2 underline underline-offset-4">Shop now</span>
                ) : null}
              </div>
            ) : (
              <p className="mt-2 rounded-md border border-dashed border-line-strong px-4 py-2 text-center text-small text-ink-muted">
                {value.enabled ? 'Write a message to see the bar.' : 'The bar is switched off.'}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-3 border-t border-line p-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-small text-ink-muted" aria-live="polite">
            {changed ? 'You have unsaved changes.' : 'No unsaved changes.'}
          </p>
          <div className="flex items-center gap-3">
            {changed ? (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setValue(saved);
                  setResult(null);
                }}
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
        {result?.error ? (
          <Alert tone="error" className="mx-5 mb-5">
            {result.error}
          </Alert>
        ) : null}
      </form>
    </section>
  );
}
