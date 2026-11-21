'use client';

import {
  AGE_GROUPS,
  AGE_GROUP_LABELS,
  PRODUCT_OPTIONS_MAX,
  PRODUCT_STATUS_LABELS,
  PRODUCT_STATUS_TONES,
  productInputSchema,
  type AdminCategory,
  type AdminProduct,
} from '@mm/contracts';
import {
  Alert,
  Button,
  Checkbox,
  Field,
  FormErrorSummary,
  IconButton,
  Input,
  Select,
  StatusPill,
  Switch,
  Textarea,
  notify,
} from '@mm/ui';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, useTransition, type FormEvent, type ReactNode } from 'react';
import { issuesToFieldErrors } from '@/lib/action-result';
import {
  draftFromProduct,
  effectiveSlug,
  emptyDraft,
  friendlyMessage,
  newKey,
  syncVariants,
  toInput,
  type ProductDraft,
  type VariantDraft,
} from '../product-draft';
import { changeProductStatus, saveProduct } from '../server/product-actions';
import { PhotosSection } from './photos-section';
import { VariantCard } from './variant-card';

const FIELD_LABELS: Record<string, string> = {
  title: 'Name',
  slug: 'Web address',
  brand: 'Brand',
  shortDescription: 'Short description',
  description: 'Description',
  primaryCategoryId: 'Category',
  categoryIds: 'Extra categories',
  tags: 'Tags',
  seoTitle: 'Search title',
  seoDescription: 'Search description',
  options: 'Options',
  variants: 'Variants',
};
const VARIANT_FIELDS: Record<string, string> = {
  sku: 'SKU',
  priceMinor: 'Price',
  salePriceMinor: 'Sale price',
  saleStartsAt: 'Sale start',
  saleEndsAt: 'Sale end',
  optionValues: 'Options',
  lowStockThreshold: 'Low-stock alert',
  weightGrams: 'Weight',
  initialStock: 'Opening stock',
};

const fieldId = (path: string) => `product-${path.replace(/\./g, '-')}`;

/** Field errors for the draft under the same contract the API uses ({} when it is valid). */
function validateDraft(draft: ProductDraft, isNew: boolean): Record<string, string> {
  const parsed = productInputSchema.safeParse(toInput(draft, isNew));
  if (parsed.success) return {};
  const found = issuesToFieldErrors(parsed.error.issues);
  return Object.fromEntries(Object.entries(found).map(([p, m]) => [p, friendlyMessage(p, m)]));
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  const id = `section-${title.toLowerCase().replace(/[^a-z]+/g, '-')}`;
  return (
    <section aria-labelledby={id} className="rounded-lg border border-line bg-surface p-5">
      <h2 id={id} className="text-h3 font-semibold text-ink">
        {title}
      </h2>
      {description ? <p className="mt-1 text-small text-ink-muted">{description}</p> : null}
      <div className="mt-4 flex flex-col gap-4">{children}</div>
    </section>
  );
}

/**
 * Full-page product editor (docs/PLAN.md §5.5): main column for content, price and variants; side
 * column for status, organisation and merchandising. Validated with the same contract as the API.
 */
export function ProductEditor({
  product,
  categories,
  canWrite,
  canPublish,
}: {
  product: AdminProduct | null;
  categories: AdminCategory[];
  canWrite: boolean;
  canPublish: boolean;
}) {
  const router = useRouter();
  const [saved, setSaved] = useState(product);
  const [initial, setInitial] = useState(() =>
    product ? draftFromProduct(product) : emptyDraft(),
  );
  const [draft, setDraftState] = useState(initial);
  /** Save attempts: client validation runs live after the first one; the summary refocuses on each. */
  const [attempts, setAttempts] = useState(0);
  /** Field errors from the last save; cleared as soon as anything is edited. */
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<{ message: string; stale: boolean } | null>(null);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [pending, startTransition] = useTransition();

  const isNew = saved === null;
  const clientErrors = useMemo(
    () => (attempts > 0 ? validateDraft(draft, isNew) : {}),
    [attempts, draft, isNew],
  );
  const errors = useMemo(
    () => ({ ...clientErrors, ...serverErrors }),
    [clientErrors, serverErrors],
  );
  const setDraft: typeof setDraftState = (value) => {
    setServerErrors((current) => (Object.keys(current).length > 0 ? {} : current));
    setDraftState(value);
  };
  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(initial), [draft, initial]);
  const readOnly = !canWrite;

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const set = <K extends keyof ProductDraft>(key: K, value: ProductDraft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));
  const setVariant = (index: number, patch: Partial<VariantDraft>) =>
    setDraft((current) => ({
      ...current,
      variants: current.variants.map((v, i) => (i === index ? { ...v, ...patch } : v)),
    }));
  /** Rebuilds the variant list after the options change (on blur, so typing doesn't thrash it). */
  const applyOptions = (next: ProductDraft) => {
    const { variants, tooMany } = syncVariants(next);
    setDraft({ ...next, variants: tooMany ? next.variants : variants });
    if (tooMany) {
      setServerErrors({ options: 'That makes more than 100 variants. Use fewer values.' });
    }
  };

  const summary = Object.entries(errors).map(([path, message]) => {
    const [head, index, field] = path.split('.');
    let label = FIELD_LABELS[head ?? ''] ?? head;
    if (head === 'variants' && index !== undefined) {
      const fieldLabel = field ? (VARIANT_FIELDS[field] ?? field) : 'Variant';
      label = draft.hasOptions ? `Variant ${Number(index) + 1} · ${fieldLabel}` : fieldLabel;
    } else if (head === 'options' && index !== undefined) {
      label = `Option ${Number(index) + 1} ${field === 'values' ? 'values' : 'name'}`;
    }
    return { fieldId: fieldId(path), message: `${label}: ${message}` };
  });

  const save = (event: FormEvent) => {
    event.preventDefault();
    setAttempts((count) => count + 1);
    setFormError(null);
    if (Object.keys(validateDraft(draft, isNew)).length > 0) return;
    const input = toInput(draft, isNew);
    startTransition(async () => {
      const result = await saveProduct({
        id: saved?.id,
        expectedVersion: saved?.version,
        product: input,
      });
      if (!result.ok) {
        setServerErrors(result.fieldErrors ?? {});
        setFormError(
          result.error
            ? { message: result.error, stale: result.error.startsWith('Someone else saved') }
            : null,
        );
        return;
      }
      setFormError(null);
      if (isNew) {
        notify.success('Product created as a draft');
        setInitial(draft);
        router.replace(`/products/${result.data.id}`);
        return;
      }
      const next = draftFromProduct(result.data);
      setSaved(result.data);
      setInitial(next);
      setDraft(next);
      notify.success('Product saved');
    });
  };

  const transition = (action: 'publish' | 'archive' | 'restore') => {
    if (!saved) return;
    startTransition(async () => {
      const result = await changeProductStatus(saved.id, action, saved.version);
      if (!result.ok) {
        notify.error(result.error ?? 'Could not change the status.');
        return;
      }
      setSaved(result.data);
      notify.success(
        action === 'publish'
          ? `${result.data.title} is live`
          : action === 'archive'
            ? `${result.data.title} archived`
            : `${result.data.title} is a draft again`,
      );
      router.refresh();
    });
  };

  const discard = () => {
    if (isNew) router.push('/products');
    else {
      setDraft(initial);
      setAttempts(0);
      setFormError(null);
    }
  };

  const visibleCategories = categories.filter(
    (c) => !categoryFilter || c.name.toLowerCase().includes(categoryFilter.toLowerCase()),
  );
  const slug = effectiveSlug(draft);
  const variantLabel = (variant: VariantDraft) =>
    Object.entries(variant.optionValues)
      .map(([, value]) => value)
      .join(' / ') || 'Default';

  return (
    <form onSubmit={save} noValidate className="mx-auto flex max-w-6xl flex-col gap-5 pb-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link
            href="/products"
            className="inline-flex min-h-11 items-center gap-1 text-small text-ink-muted hover:text-ink"
          >
            <ArrowLeft aria-hidden className="size-4" /> Products
          </Link>
          <h1 className="flex flex-wrap items-center gap-3 text-h1 font-semibold text-ink">
            {saved?.title ?? 'New product'}
            {saved ? (
              <StatusPill tone={PRODUCT_STATUS_TONES[saved.status]}>
                {PRODUCT_STATUS_LABELS[saved.status]}
              </StatusPill>
            ) : null}
          </h1>
        </div>
      </div>

      <FormErrorSummary
        errors={summary}
        focusKey={attempts}
        title="Please fix these before saving"
      />
      {formError ? (
        <Alert tone="error">
          {formError.message}{' '}
          {formError.stale ? (
            <Button variant="link" onClick={() => window.location.reload()}>
              Reload
            </Button>
          ) : null}
        </Alert>
      ) : null}

      <fieldset
        disabled={readOnly || pending}
        className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]"
      >
        <div className="flex min-w-0 flex-col gap-5">
          <Section title="Basics">
            <Field id={fieldId('title')} label="Name" error={errors.title} required>
              <Input
                value={draft.title}
                onChange={(e) => set('title', e.target.value)}
                density="compact"
              />
            </Field>
            <Field
              id={fieldId('shortDescription')}
              label="Short description"
              optional
              hint="One line under the name on product cards."
              error={errors.shortDescription}
            >
              <Input
                value={draft.shortDescription}
                onChange={(e) => set('shortDescription', e.target.value)}
                maxLength={300}
                density="compact"
              />
            </Field>
            <Field
              id={fieldId('description')}
              label="Description"
              optional
              hint='Leave a blank line between paragraphs. Start a line with "- " for a bullet point.'
              error={errors.description}
            >
              <Textarea
                value={draft.description}
                onChange={(e) => set('description', e.target.value)}
                rows={8}
                density="compact"
                className="h-auto py-2"
              />
            </Field>
            <Field id={fieldId('brand')} label="Brand" optional error={errors.brand}>
              <Input
                value={draft.brand}
                onChange={(e) => set('brand', e.target.value)}
                density="compact"
              />
            </Field>
          </Section>

          <Section
            title="Photos"
            description="Clear photos on a plain background sell best. Each needs a short description for customers using screen readers."
          >
            {saved ? (
              <PhotosSection
                productId={saved.id}
                productTitle={saved.title}
                initialImages={saved.images}
                canWrite={canWrite}
              />
            ) : (
              <p className="text-small text-ink-muted">
                Save the draft first, then add photos here.
              </p>
            )}
          </Section>

          <Section
            title="Price and stock"
            description="Prices include tax. Stock changes after saving go through Inventory."
          >
            <Switch
              label="This product comes in options like size or colour"
              checked={draft.hasOptions}
              onCheckedChange={(hasOptions) =>
                setDraft((current) => {
                  if (!hasOptions) {
                    return { ...current, hasOptions, variants: current.variants.slice(0, 1) };
                  }
                  const withOption = {
                    ...current,
                    hasOptions,
                    options: current.options.length
                      ? current.options
                      : [{ key: newKey(), name: 'Size', values: '' }],
                  };
                  return withOption;
                })
              }
            />
            {errors.options ? (
              <Alert id={fieldId('options')} tabIndex={-1} tone="error">
                {errors.options}
              </Alert>
            ) : null}
            {errors.variants ? (
              <Alert id={fieldId('variants')} tabIndex={-1} tone="error">
                {errors.variants}
              </Alert>
            ) : null}

            {draft.hasOptions ? (
              <div className="flex flex-col gap-3">
                {draft.options.map((option, index) => (
                  <div
                    key={option.key}
                    className="grid items-end gap-3 sm:grid-cols-[180px_1fr_auto]"
                  >
                    <Field
                      id={fieldId(`options.${index}.name`)}
                      label={`Option ${index + 1}`}
                      error={errors[`options.${index}.name`]}
                    >
                      <Input
                        value={option.name}
                        placeholder="Size"
                        density="compact"
                        onChange={(e) =>
                          set(
                            'options',
                            draft.options.map((o, i) =>
                              i === index ? { ...o, name: e.target.value } : o,
                            ),
                          )
                        }
                        onBlur={() => applyOptions(draft)}
                      />
                    </Field>
                    <Field
                      id={fieldId(`options.${index}.values`)}
                      label="Values"
                      hint="Separate with commas, e.g. 0-6M, 6-12M, 1-2Y"
                      error={errors[`options.${index}.values`]}
                    >
                      <Input
                        value={option.values}
                        density="compact"
                        onChange={(e) =>
                          set(
                            'options',
                            draft.options.map((o, i) =>
                              i === index ? { ...o, values: e.target.value } : o,
                            ),
                          )
                        }
                        onBlur={() => applyOptions(draft)}
                      />
                    </Field>
                    <IconButton
                      label={`Remove option ${option.name || index + 1}`}
                      variant="ghost"
                      onClick={() =>
                        applyOptions({
                          ...draft,
                          options: draft.options.filter((_, i) => i !== index),
                        })
                      }
                    >
                      <Trash2 />
                    </IconButton>
                  </div>
                ))}
                {draft.options.length < PRODUCT_OPTIONS_MAX ? (
                  <div>
                    <Button
                      variant="secondary"
                      size="sm"
                      leadingIcon={<Plus />}
                      onClick={() =>
                        set('options', [...draft.options, { key: newKey(), name: '', values: '' }])
                      }
                    >
                      Add another option
                    </Button>
                  </div>
                ) : null}
                <p className="text-small text-ink-muted">
                  {draft.variants.length} variant{draft.variants.length === 1 ? '' : 's'}. Turn off
                  combinations you don&apos;t sell.
                </p>
                {draft.variants.map((variant, index) => (
                  <VariantCard
                    key={variant.key}
                    variant={variant}
                    index={index}
                    label={variantLabel(variant)}
                    errors={errors}
                    fieldId={fieldId}
                    onChange={(patch) => setVariant(index, patch)}
                  />
                ))}
              </div>
            ) : (
              <VariantCard
                variant={draft.variants[0]!}
                index={0}
                label={null}
                errors={errors}
                fieldId={fieldId}
                onChange={(patch) => setVariant(0, patch)}
              />
            )}
          </Section>

          <Section title="Search engine listing" description="How the product appears in Google.">
            <Field
              id={fieldId('slug')}
              label="Web address"
              hint={`mamaandmini.pk/p/${slug || '…'}${saved?.publishedAt && slug !== saved.slug ? ' · the old address will redirect here' : ''}`}
              error={errors.slug}
            >
              <Input
                value={slug}
                onChange={(e) =>
                  setDraft((c) => ({ ...c, slug: e.target.value, slugTouched: true }))
                }
                spellCheck={false}
                density="compact"
              />
            </Field>
            <Field
              id={fieldId('seoTitle')}
              label="Title"
              optional
              hint={`${draft.seoTitle.length}/70 · Defaults to the product name`}
              error={errors.seoTitle}
            >
              <Input
                value={draft.seoTitle}
                onChange={(e) => set('seoTitle', e.target.value)}
                maxLength={70}
                density="compact"
              />
            </Field>
            <Field
              id={fieldId('seoDescription')}
              label="Description"
              optional
              hint={`${draft.seoDescription.length}/160`}
              error={errors.seoDescription}
            >
              <Textarea
                value={draft.seoDescription}
                onChange={(e) => set('seoDescription', e.target.value)}
                maxLength={160}
                rows={2}
                density="compact"
                className="h-auto py-2"
              />
            </Field>
            <div aria-hidden className="rounded-md bg-surface-muted p-3">
              <p className="truncate text-body text-info">
                {draft.seoTitle || draft.title || 'Product name'} | Mama &amp; Mini
              </p>
              <p className="text-caption text-success">mamaandmini.pk › p › {slug || '…'}</p>
              <p className="line-clamp-2 text-caption text-ink-muted">
                {draft.seoDescription ||
                  draft.shortDescription ||
                  'A short description appears here.'}
              </p>
            </div>
          </Section>
        </div>

        <div className="flex flex-col gap-5">
          <Section title="Status">
            {saved ? (
              <>
                <p className="text-small text-ink-muted">
                  {saved.status === 'active'
                    ? 'Live: customers can find and buy it.'
                    : saved.status === 'draft'
                      ? 'Draft: only staff can see it.'
                      : 'Archived: hidden from the store and from active lists.'}
                </p>
                {canPublish ? (
                  <div className="flex flex-wrap gap-2">
                    {saved.status !== 'active' && saved.status !== 'archived' ? (
                      <Button disabled={dirty} onClick={() => transition('publish')}>
                        Publish
                      </Button>
                    ) : null}
                    {saved.status === 'archived' ? (
                      <Button
                        variant="secondary"
                        disabled={dirty}
                        onClick={() => transition('restore')}
                      >
                        Restore as draft
                      </Button>
                    ) : (
                      <Button
                        variant="secondary"
                        disabled={dirty}
                        onClick={() => transition('archive')}
                      >
                        Archive
                      </Button>
                    )}
                  </div>
                ) : null}
                {canPublish && dirty ? (
                  <p className="text-meta text-ink-muted">Save your changes first.</p>
                ) : null}
              </>
            ) : (
              <p className="text-small text-ink-muted">
                New products are saved as drafts. Publish when the details and photos are ready.
              </p>
            )}
          </Section>

          <Section title="Organisation">
            <Field
              id={fieldId('primaryCategoryId')}
              label="Category"
              error={errors.primaryCategoryId}
              required
            >
              <Select
                value={draft.primaryCategoryId}
                onChange={(e) => set('primaryCategoryId', e.target.value)}
                density="compact"
              >
                <option value="">Choose a category</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {`${'— '.repeat(c.depth - 1)}${c.name}`}
                  </option>
                ))}
              </Select>
            </Field>
            <fieldset className="flex flex-col gap-2">
              <legend className="text-small font-medium text-ink">Also show in</legend>
              <Input
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                placeholder="Filter categories"
                aria-label="Filter categories"
                density="compact"
              />
              <div className="max-h-56 overflow-y-auto rounded-md border border-line p-2">
                {visibleCategories
                  .filter((c) => c.id !== draft.primaryCategoryId)
                  .map((c) => (
                    <Checkbox
                      key={c.id}
                      label={
                        c.path.split('/').length > 1
                          ? `${c.name} · ${c.path.split('/')[0]}`
                          : c.name
                      }
                      checked={draft.categoryIds.includes(c.id)}
                      onCheckedChange={(checked) =>
                        set(
                          'categoryIds',
                          checked === true
                            ? [...draft.categoryIds, c.id]
                            : draft.categoryIds.filter((id) => id !== c.id),
                        )
                      }
                    />
                  ))}
              </div>
            </fieldset>
            <fieldset className="flex flex-col gap-2">
              <legend className="text-small font-medium text-ink">Ages</legend>
              {AGE_GROUPS.map((group) => (
                <Checkbox
                  key={group}
                  label={`${AGE_GROUP_LABELS[group].label} (${AGE_GROUP_LABELS[group].range})`}
                  checked={draft.ageGroups.includes(group)}
                  onCheckedChange={(checked) =>
                    set(
                      'ageGroups',
                      checked === true
                        ? [...draft.ageGroups, group]
                        : draft.ageGroups.filter((g) => g !== group),
                    )
                  }
                />
              ))}
            </fieldset>
            <Field
              id={fieldId('tags')}
              label="Tags"
              optional
              hint="Separate with commas."
              error={errors.tags}
            >
              <Input
                value={draft.tags}
                onChange={(e) => set('tags', e.target.value)}
                density="compact"
              />
            </Field>
          </Section>

          <Section title="Merchandising">
            <Switch
              label="Featured"
              description="Hero spots and the homepage."
              checked={draft.isFeatured}
              onCheckedChange={(v) => set('isFeatured', v)}
            />
            <Switch
              label="Popular"
              description="Counts as a bestseller."
              checked={draft.isPopular}
              onCheckedChange={(v) => set('isPopular', v)}
            />
            <Switch
              label="Mama's favourite"
              description="A staff pick badge."
              checked={draft.isStaffPick}
              onCheckedChange={(v) => set('isStaffPick', v)}
            />
          </Section>
        </div>
      </fieldset>

      {canWrite && (dirty || isNew) ? (
        <div className="sticky bottom-16 z-20 -mx-4 flex items-center justify-end gap-3 border-t border-line bg-surface/95 px-4 py-3 shadow-e2 backdrop-blur md:bottom-0 md:mx-0 md:rounded-lg md:border">
          <p className="mr-auto text-small text-ink-muted">
            {isNew ? 'New product' : 'Unsaved changes'}
          </p>
          <Button variant="secondary" onClick={discard} disabled={pending}>
            {isNew ? 'Cancel' : 'Discard'}
          </Button>
          <Button type="submit" loading={pending} loadingLabel="Saving">
            {isNew ? 'Save draft' : 'Save'}
          </Button>
        </div>
      ) : null}
    </form>
  );
}
