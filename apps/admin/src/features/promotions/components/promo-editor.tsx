'use client';

import {
  PROMO_PERCENT_MAX,
  PROMO_TYPE_LABELS,
  PROMO_TYPES,
  describePromo,
  type AdminCategory,
  type AdminPromo,
  type AdminPromoInput,
  type PromoType,
} from '@mm/contracts';
import {
  Alert,
  Button,
  Checkbox,
  Field,
  FormErrorSummary,
  Input,
  Select,
  Switch,
  Textarea,
  cn,
  notify,
} from '@mm/ui';
import { useRouter } from 'next/navigation';
import { useState, useTransition, type FormEvent } from 'react';
import { createPromo, updatePromo } from '../server/actions';

/** The form keeps money in rupees as typed; the API takes paisa. */
type Draft = {
  code: string;
  description: string;
  type: PromoType;
  percent: string;
  amount: string;
  maxDiscount: string;
  minSubtotal: string;
  startsOn: string;
  endsOn: string;
  maxUses: string;
  perCustomerLimit: string;
  firstOrderOnly: boolean;
  excludeSaleItems: boolean;
  isActive: boolean;
  categoryMode: 'all' | 'include' | 'exclude';
  categoryIds: string[];
};

const rupees = (minor: number | null) => (minor === null ? '' : String(minor / 100));
const toMinor = (value: string): number | null => {
  const trimmed = value.replace(/,/g, '').trim();
  if (!trimmed) return null;
  const number = Number(trimmed);
  return Number.isFinite(number) ? Math.round(number * 100) : NaN;
};
const toInt = (value: string): number | null => {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const number = Number(trimmed);
  return Number.isInteger(number) ? number : NaN;
};

function draftFrom(promo: AdminPromo | null): Draft {
  return {
    code: promo?.code ?? '',
    description: promo?.description ?? '',
    type: promo?.type ?? 'percentage',
    percent: promo?.type === 'percentage' ? String(promo.value) : '',
    amount: promo?.type === 'fixed' ? rupees(promo.value) : '',
    maxDiscount: rupees(promo?.maxDiscountMinor ?? null),
    minSubtotal: promo && promo.minSubtotalMinor > 0 ? rupees(promo.minSubtotalMinor) : '',
    startsOn: promo?.startsOn ?? '',
    endsOn: promo?.endsOn ?? '',
    maxUses: promo?.maxUses === null || !promo ? '' : String(promo.maxUses),
    perCustomerLimit: String(promo?.perCustomerLimit ?? 1),
    firstOrderOnly: promo?.firstOrderOnly ?? false,
    excludeSaleItems: promo?.excludeSaleItems ?? false,
    isActive: promo?.isActive ?? true,
    categoryMode: promo?.includeCategoryIds.length
      ? 'include'
      : promo?.excludeCategoryIds.length
        ? 'exclude'
        : 'all',
    categoryIds: promo?.includeCategoryIds.length
      ? promo.includeCategoryIds
      : (promo?.excludeCategoryIds ?? []),
  };
}

/** What the API gets. Unparseable numbers are sent as-is so the contract names the field. */
function inputFrom(draft: Draft): AdminPromoInput {
  const value =
    draft.type === 'percentage'
      ? (toInt(draft.percent) ?? 0)
      : draft.type === 'fixed'
        ? (toMinor(draft.amount) ?? 0)
        : 0;
  const categories = draft.type === 'free_shipping' ? 'all' : draft.categoryMode;
  return {
    code: draft.code,
    description: draft.description,
    type: draft.type,
    value,
    maxDiscountMinor: draft.type === 'percentage' ? toMinor(draft.maxDiscount) : null,
    minSubtotalMinor: toMinor(draft.minSubtotal) ?? 0,
    startsOn: draft.startsOn || null,
    endsOn: draft.endsOn || null,
    maxUses: toInt(draft.maxUses),
    perCustomerLimit: draft.firstOrderOnly ? 1 : (toInt(draft.perCustomerLimit) ?? 1),
    firstOrderOnly: draft.firstOrderOnly,
    excludeSaleItems: draft.type === 'free_shipping' ? false : draft.excludeSaleItems,
    isActive: draft.isActive,
    includeCategoryIds: categories === 'include' ? draft.categoryIds : [],
    excludeCategoryIds: categories === 'exclude' ? draft.categoryIds : [],
  };
}

const LABELS: Record<string, string> = {
  code: 'Code',
  description: 'Note for staff',
  type: 'Type',
  value: 'Discount',
  maxDiscountMinor: 'Most taken off',
  minSubtotalMinor: 'Minimum order',
  startsOn: 'Starts',
  endsOn: 'Ends',
  maxUses: 'Total uses',
  perCustomerLimit: 'Uses per customer',
  includeCategoryIds: 'Categories',
  excludeCategoryIds: 'Categories',
};

/** Contract and API paths (an update nests them under "promo.") as this form's field keys. */
function normalise(errors: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [path, message] of Object.entries(errors)) {
    const key = path.replace(/^promo\./, '').split('.')[0]!;
    out[key === 'excludeCategoryIds' ? 'includeCategoryIds' : key] ??= message;
  }
  return out;
}

const fieldId = (key: string) => `promo-${key}`;

/** Which error a form field answers, where the names differ. */
const ERROR_KEYS: Partial<Record<keyof Draft, string>> = {
  type: 'value',
  percent: 'value',
  amount: 'value',
  maxDiscount: 'maxDiscountMinor',
  minSubtotal: 'minSubtotalMinor',
  categoryMode: 'includeCategoryIds',
  categoryIds: 'includeCategoryIds',
};

/**
 * Create or change a promo code (docs/PLAN.md §5.6 "Promo codes"), with a live plain-language
 * summary of what shoppers will get.
 */
export function PromoEditor({
  promo,
  categories,
  canWrite,
}: {
  promo: AdminPromo | null;
  categories: AdminCategory[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState(() => draftFrom(promo));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [pending, startTransition] = useTransition();
  const isNew = promo === null;

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
    // Changing a field clears its error: the message has done its job.
    const errorKey = ERROR_KEYS[key] ?? key;
    setErrors((current) => {
      if (!(errorKey in current)) return current;
      const next = { ...current };
      delete next[errorKey];
      return next;
    });
  };

  const input = inputFrom(draft);
  const valueOk = Number.isFinite(input.value) && (input.value ?? 0) > 0;
  const preview =
    draft.type === 'free_shipping' || valueOk
      ? describePromo({
          type: draft.type,
          value: input.value ?? 0,
          maxDiscountMinor: Number.isFinite(input.maxDiscountMinor)
            ? (input.maxDiscountMinor ?? null)
            : null,
          minSubtotalMinor: Number.isFinite(input.minSubtotalMinor)
            ? (input.minSubtotalMinor ?? 0)
            : 0,
          endsOn: input.endsOn ?? null,
          perCustomerLimit: Number.isFinite(input.perCustomerLimit)
            ? (input.perCustomerLimit ?? 1)
            : 1,
          firstOrderOnly: draft.firstOrderOnly,
          excludeSaleItems: input.excludeSaleItems ?? false,
          categoryRule:
            input.includeCategoryIds?.length && draft.categoryIds.length
              ? 'some'
              : input.excludeCategoryIds?.length && draft.categoryIds.length
                ? 'excludes'
                : null,
        })
      : null;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const numbers = [
      'value',
      'maxDiscountMinor',
      'minSubtotalMinor',
      'maxUses',
      'perCustomerLimit',
    ];
    const notNumbers: Record<string, string> = {};
    for (const key of numbers) {
      if (Number.isNaN(input[key as keyof AdminPromoInput])) notNumbers[key] = 'Enter a number';
    }
    if (Object.keys(notNumbers).length > 0) {
      setErrors(notNumbers);
      setAttempt((n) => n + 1);
      return;
    }
    startTransition(async () => {
      const result = isNew
        ? await createPromo(input)
        : await updatePromo(promo.id, input, promo.version);
      if (result.ok) {
        notify.success(isNew ? `${result.data.code} created` : `${result.data.code} saved`);
        setErrors({});
        if (isNew) router.push(`/promo-codes/${result.data.id}`);
        else router.refresh();
        return;
      }
      setErrors(normalise(result.fieldErrors ?? {}));
      setFormError(result.error ?? null);
      setAttempt((n) => n + 1);
    });
  };

  const summary = Object.entries(errors).map(([key, message]) => ({
    fieldId: fieldId(key),
    message: `${LABELS[key] ?? key}: ${message}`,
  }));

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <FormErrorSummary errors={summary} focusKey={attempt} />
      {formError ? <Alert tone="error">{formError}</Alert> : null}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-5">
          <section className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-5">
            <h2 className="text-h3 font-semibold text-ink">Code and discount</h2>
            <Field
              id={fieldId('code')}
              label="Code"
              hint="What shoppers type, e.g. EID15. Letters and numbers; it isn't case-sensitive."
              error={errors.code}
              required
            >
              <Input
                value={draft.code}
                onChange={(event) => set('code', event.target.value.toUpperCase())}
                maxLength={24}
                autoCapitalize="characters"
                spellCheck={false}
                density="compact"
                className="font-mono uppercase"
                disabled={!canWrite}
              />
            </Field>
            <Field id={fieldId('type')} label="Type" error={errors.type} required>
              <Select
                value={draft.type}
                onChange={(event) => set('type', event.target.value as PromoType)}
                density="compact"
                disabled={!canWrite}
              >
                {PROMO_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {PROMO_TYPE_LABELS[type]}
                  </option>
                ))}
              </Select>
            </Field>
            {draft.type === 'percentage' ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  id={fieldId('value')}
                  label="Percentage off"
                  hint={`1 to ${PROMO_PERCENT_MAX}`}
                  error={errors.value}
                  required
                >
                  <Input
                    value={draft.percent}
                    onChange={(event) => set('percent', event.target.value)}
                    inputMode="numeric"
                    density="compact"
                    disabled={!canWrite}
                  />
                </Field>
                <Field
                  id={fieldId('maxDiscountMinor')}
                  label="Most taken off (Rs)"
                  hint="Leave empty for no cap."
                  error={errors.maxDiscountMinor}
                  optional
                >
                  <Input
                    value={draft.maxDiscount}
                    onChange={(event) => set('maxDiscount', event.target.value)}
                    inputMode="numeric"
                    density="compact"
                    disabled={!canWrite}
                  />
                </Field>
              </div>
            ) : draft.type === 'fixed' ? (
              <Field id={fieldId('value')} label="Amount off (Rs)" error={errors.value} required>
                <Input
                  value={draft.amount}
                  onChange={(event) => set('amount', event.target.value)}
                  inputMode="numeric"
                  density="compact"
                  disabled={!canWrite}
                />
              </Field>
            ) : (
              <p className="text-small text-ink-muted">
                Takes the delivery fee off the order, wherever it&rsquo;s going.
              </p>
            )}
            <Field
              id={fieldId('minSubtotalMinor')}
              label="Minimum order (Rs)"
              hint="Items total before delivery. Leave empty for any amount."
              error={errors.minSubtotalMinor}
              optional
            >
              <Input
                value={draft.minSubtotal}
                onChange={(event) => set('minSubtotal', event.target.value)}
                inputMode="numeric"
                density="compact"
                disabled={!canWrite}
              />
            </Field>
            <Field
              id={fieldId('description')}
              label="Note for staff"
              hint="Not shown to shoppers, e.g. where the code was shared."
              error={errors.description}
              optional
            >
              <Textarea
                value={draft.description}
                onChange={(event) => set('description', event.target.value)}
                rows={2}
                maxLength={120}
                disabled={!canWrite}
              />
            </Field>
          </section>

          <section className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-5">
            <h2 className="text-h3 font-semibold text-ink">Limits</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                id={fieldId('startsOn')}
                label="Starts"
                hint="Pakistan time, from the start of the day."
                error={errors.startsOn}
                optional
              >
                <Input
                  type="date"
                  value={draft.startsOn}
                  onChange={(event) => set('startsOn', event.target.value)}
                  density="compact"
                  disabled={!canWrite}
                />
              </Field>
              <Field
                id={fieldId('endsOn')}
                label="Ends"
                hint="Works until the end of this day."
                error={errors.endsOn}
                optional
              >
                <Input
                  type="date"
                  value={draft.endsOn}
                  onChange={(event) => set('endsOn', event.target.value)}
                  density="compact"
                  disabled={!canWrite}
                />
              </Field>
              <Field
                id={fieldId('maxUses')}
                label="Total uses"
                hint="Across all shoppers. Leave empty for no limit."
                error={errors.maxUses}
                optional
              >
                <Input
                  value={draft.maxUses}
                  onChange={(event) => set('maxUses', event.target.value)}
                  inputMode="numeric"
                  density="compact"
                  disabled={!canWrite}
                />
              </Field>
              <Field
                id={fieldId('perCustomerLimit')}
                label="Uses per customer"
                hint="Counted by account, phone and email."
                error={errors.perCustomerLimit}
              >
                <Input
                  value={draft.firstOrderOnly ? '1' : draft.perCustomerLimit}
                  onChange={(event) => set('perCustomerLimit', event.target.value)}
                  inputMode="numeric"
                  density="compact"
                  disabled={!canWrite || draft.firstOrderOnly}
                />
              </Field>
            </div>
            <Checkbox
              checked={draft.firstOrderOnly}
              onCheckedChange={(checked) => set('firstOrderOnly', checked === true)}
              label="First order only"
              description="Only for shoppers who haven't ordered before."
              disabled={!canWrite}
            />
            {draft.type !== 'free_shipping' ? (
              <Checkbox
                checked={draft.excludeSaleItems}
                onCheckedChange={(checked) => set('excludeSaleItems', checked === true)}
                label="Not on sale items"
                description="Items already reduced don't count towards the discount."
                disabled={!canWrite}
              />
            ) : null}
          </section>

          {draft.type !== 'free_shipping' ? (
            <section
              className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-5"
              aria-describedby={errors.includeCategoryIds ? 'promo-categories-error' : undefined}
            >
              <h2 id={fieldId('includeCategoryIds')} className="text-h3 font-semibold text-ink">
                Which items
              </h2>
              <Select
                aria-label="Which items the code works on"
                value={draft.categoryMode}
                onChange={(event) =>
                  set('categoryMode', event.target.value as Draft['categoryMode'])
                }
                density="compact"
                disabled={!canWrite}
              >
                <option value="all">Everything</option>
                <option value="include">Only items in these categories</option>
                <option value="exclude">Everything except these categories</option>
              </Select>
              {draft.categoryMode !== 'all' ? (
                <>
                  <p className="text-meta text-ink-muted">
                    Choosing a category includes everything below it.
                  </p>
                  <ul className="flex max-h-72 flex-col gap-1 overflow-y-auto rounded-md border border-line p-2">
                    {categories.map((category) => (
                      <li
                        key={category.id}
                        style={{ paddingLeft: `${(category.depth - 1) * 1.25}rem` }}
                      >
                        <Checkbox
                          checked={draft.categoryIds.includes(category.id)}
                          onCheckedChange={(checked) =>
                            set(
                              'categoryIds',
                              checked === true
                                ? [...draft.categoryIds, category.id]
                                : draft.categoryIds.filter((id) => id !== category.id),
                            )
                          }
                          label={category.name}
                          disabled={!canWrite}
                        />
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
              {errors.includeCategoryIds ? (
                <p id="promo-categories-error" className="text-meta font-medium text-danger">
                  {errors.includeCategoryIds}
                </p>
              ) : null}
            </section>
          ) : null}
        </div>

        <aside className="flex flex-col gap-4 lg:sticky lg:top-20 lg:self-start">
          <section className="rounded-lg border border-line bg-surface p-5" aria-live="polite">
            <h2 className="text-small font-semibold text-ink-muted">Shoppers get</h2>
            <p className={cn('mt-1 text-body text-ink', !preview && 'text-ink-muted')}>
              {preview ?? 'Enter the discount to see a summary.'}
            </p>
            {draft.code ? (
              <p className="mt-3 font-mono text-small font-semibold text-ink">{draft.code}</p>
            ) : null}
          </section>
          <section className="rounded-lg border border-line bg-surface p-5">
            <Switch
              id={fieldId('isActive')}
              checked={draft.isActive}
              onCheckedChange={(checked) => set('isActive', checked)}
              label="Code is on"
              description="Turn it off to stop it working straight away. Orders already placed keep their discount."
              disabled={!canWrite}
            />
          </section>
          {canWrite ? (
            <Button type="submit" loading={pending} loadingLabel="Saving…" fullWidth>
              {isNew ? 'Create code' : 'Save changes'}
            </Button>
          ) : (
            <p className="text-small text-ink-muted">You can view codes but not change them.</p>
          )}
        </aside>
      </div>
    </form>
  );
}
