'use client';

import {
  IMPORT_FIELDS,
  IMPORT_FIELD_LABELS,
  REQUIRED_IMPORT_FIELDS,
  type AdminCategory,
  type ImportField,
  type ImportJob,
  type ImportRow,
} from '@mm/contracts';
import { Alert, Button, ConfirmDialog, Select, StatusPill, notify } from '@mm/ui';
import { buttonVariants } from '@mm/ui/server';
import { CheckCircle2, Download } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState, useTransition, type ReactNode } from 'react';
import {
  commitImport,
  getImport,
  loadImportRows,
  saveImportCategories,
  setImportColumns,
  validateImport,
} from '../server/actions';

const STATUS_LABELS: Record<ImportJob['status'], string> = {
  uploaded: 'Not checked yet',
  validating: 'Checking',
  validated: 'Checked',
  committing: 'Importing',
  completed: 'Imported',
  failed: 'Failed',
};

function Step({
  number,
  title,
  description,
  children,
}: {
  number: number;
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  const id = `import-step-${number}`;
  return (
    <section aria-labelledby={id} className="rounded-lg border border-line bg-surface p-5">
      <h2 id={id} className="flex items-center gap-3 text-h3 font-semibold text-ink">
        <span
          aria-hidden
          className="grid size-8 place-items-center rounded-full bg-mini text-small font-semibold text-success"
        >
          {number}
        </span>
        {title}
      </h2>
      {description ? <p className="mt-1 text-small text-ink-muted">{description}</p> : null}
      <div className="mt-4 flex flex-col gap-4">{children}</div>
    </section>
  );
}

/**
 * The import wizard (docs/PLAN.md §5.5): columns → categories → check → import → report. Each step
 * saves as it goes, so leaving and coming back resumes where you were.
 */
export function ImportWizard({
  initialJob,
  categories,
  initialProblems,
}: {
  initialJob: ImportJob;
  categories: AdminCategory[];
  initialProblems: ImportRow[];
}) {
  const [job, setJob] = useState(initialJob);
  const [columns, setColumns] = useState(initialJob.columns);
  const [choices, setChoices] = useState<Record<string, string>>(() =>
    Object.fromEntries(initialJob.sourceCategories.map((c) => [c.name, c.categoryId ?? ''])),
  );
  const [problems, setProblems] = useState(initialProblems);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();

  const editable = job.status === 'uploaded' || job.status === 'validated';
  const columnsChanged = JSON.stringify(columns) !== JSON.stringify(job.columns);
  const categoriesChanged = job.sourceCategories.some(
    (c) => (choices[c.name] ?? '') !== (c.categoryId ?? ''),
  );
  const unmapped = job.sourceCategories.filter((c) => !choices[c.name]).length;
  const importable = job.totals.create + job.totals.update;

  const sample = (field: ImportField) => {
    const column = columns[field];
    return column ? job.sampleRows.find((row) => row[column])?.[column] : undefined;
  };

  const refresh = (next: ImportJob) => {
    setJob(next);
    setColumns(next.columns);
    setChoices(Object.fromEntries(next.sourceCategories.map((c) => [c.name, c.categoryId ?? ''])));
  };

  const loadProblems = async (id: string) => {
    const rows = await loadImportRows(id, 'error');
    setProblems(rows.ok ? rows.data.data : []);
  };

  // While the import runs in the background, follow its progress.
  useEffect(() => {
    if (job.status !== 'committing') return;
    const timer = window.setInterval(async () => {
      const result = await getImport(job.id);
      if (!result.ok) return;
      setJob(result.data);
      if (result.data.status === 'completed') notify.success('Import finished');
      if (result.data.status === 'failed')
        notify.error('The import stopped. Check the file and try again.');
    }, 1500);
    return () => window.clearInterval(timer);
  }, [job.id, job.status]);

  const run = (work: () => Promise<void>) => {
    setError(null);
    startTransition(work);
  };

  const saveColumns = () =>
    run(async () => {
      const result = await setImportColumns(job.id, columns);
      if (result.ok) {
        setFieldErrors({});
        refresh(result.data);
        setProblems([]);
      } else {
        setFieldErrors(result.fieldErrors ?? {});
        setError(result.error ?? null);
      }
    });

  const check = () =>
    run(async () => {
      const result = await validateImport(job.id);
      if (!result.ok) return setError(result.error ?? 'Could not check the file.');
      refresh(result.data);
      await loadProblems(job.id);
    });

  const saveCategories = () =>
    run(async () => {
      const changed = job.sourceCategories
        .filter((c) => (choices[c.name] ?? '') !== (c.categoryId ?? ''))
        .map((c) => ({ sourceCategory: c.name, categoryId: choices[c.name] || null }));
      const saved = await saveImportCategories(changed);
      if (!saved.ok) return setError(saved.error ?? 'Could not save the categories.');
      // Re-check so the results reflect the new choices.
      const result =
        job.status === 'validated' ? await validateImport(job.id) : await getImport(job.id);
      if (!result.ok) return setError(result.error ?? 'Could not refresh the import.');
      refresh(result.data);
      if (job.status === 'validated') await loadProblems(job.id);
      notify.success('Categories saved for this and future imports');
    });

  const commit = () =>
    run(async () => {
      const result = await commitImport(job.id);
      setConfirming(false);
      if (!result.ok) return setError(result.error ?? 'Could not start the import.');
      setJob(result.data);
    });

  const categoryOptions = useMemo(
    () =>
      categories.map((c) => (
        <option key={c.id} value={c.id}>
          {`${'— '.repeat(c.depth - 1)}${c.name}`}
        </option>
      )),
    [categories],
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3 text-small text-ink-muted">
        <span className="font-medium text-ink">{job.fileName}</span>
        <span>{job.totals.rows} rows</span>
        <StatusPill
          tone={
            job.status === 'completed'
              ? 'success'
              : job.status === 'failed'
                ? 'danger'
                : job.status === 'validated'
                  ? 'info'
                  : 'warning'
          }
        >
          {STATUS_LABELS[job.status]}
        </StatusPill>
      </div>
      {error ? <Alert tone="error">{error}</Alert> : null}

      <Step
        number={1}
        title="Columns"
        description="Which column in the file holds each detail. Guessed from the header names — check them."
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {IMPORT_FIELDS.map((field) => {
            const required = REQUIRED_IMPORT_FIELDS.includes(field);
            const id = `import-column-${field}`;
            const example = sample(field);
            return (
              <div key={field} className="flex flex-col gap-1">
                <label htmlFor={id} className="text-small font-medium text-ink">
                  {IMPORT_FIELD_LABELS[field]}
                  {required ? null : (
                    <span className="font-normal text-ink-muted"> (optional)</span>
                  )}
                </label>
                <Select
                  id={id}
                  value={columns[field] ?? ''}
                  disabled={!editable || pending}
                  density="compact"
                  aria-invalid={fieldErrors[`columns.${field}`] ? true : undefined}
                  onChange={(e) =>
                    setColumns((current) => {
                      const next = { ...current };
                      if (e.target.value) next[field] = e.target.value;
                      else delete next[field];
                      return next;
                    })
                  }
                >
                  <option value="">{required ? 'Choose a column' : 'Not in this file'}</option>
                  {job.headers.map((header) => (
                    <option key={header} value={header}>
                      {header}
                    </option>
                  ))}
                </Select>
                {fieldErrors[`columns.${field}`] ? (
                  <span className="text-meta font-medium text-danger">
                    {fieldErrors[`columns.${field}`]}
                  </span>
                ) : (
                  <span className="truncate text-meta text-ink-muted">
                    {example ? `e.g. ${example}` : String.fromCharCode(0xa0)}
                  </span>
                )}
              </div>
            );
          })}
        </div>
        {editable ? (
          <div>
            <Button
              onClick={saveColumns}
              disabled={!columnsChanged}
              loading={pending && columnsChanged}
            >
              Save columns
            </Button>
          </div>
        ) : null}
      </Step>

      <Step
        number={2}
        title="Categories"
        description="Where each supplier category goes in your store. Choices are remembered for every import."
      >
        {job.sourceCategories.length === 0 ? (
          <p className="text-small text-ink-muted">Choose the category column first.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line">
            {job.sourceCategories.map((source) => {
              const id = `import-category-${source.name.replace(/[^a-z0-9]+/gi, '-')}`;
              return (
                <li
                  key={source.name}
                  className="grid items-center gap-2 py-3 sm:grid-cols-[1fr_minmax(0,320px)]"
                >
                  <label htmlFor={id} className="text-small text-ink">
                    <span className="font-medium">{source.name}</span>{' '}
                    <span className="text-ink-muted">
                      · {source.rows} row{source.rows === 1 ? '' : 's'}
                    </span>
                  </label>
                  <Select
                    id={id}
                    value={choices[source.name] ?? ''}
                    disabled={!editable || pending}
                    density="compact"
                    onChange={(e) => setChoices((c) => ({ ...c, [source.name]: e.target.value }))}
                  >
                    <option value="">Choose a store category</option>
                    {categoryOptions}
                  </Select>
                </li>
              );
            })}
          </ul>
        )}
        {editable && job.sourceCategories.length > 0 ? (
          <div className="flex flex-wrap items-center gap-3">
            <Button
              onClick={saveCategories}
              disabled={!categoriesChanged}
              loading={pending && categoriesChanged}
            >
              Save categories
            </Button>
            {unmapped > 0 ? (
              <span className="text-small text-ink-muted">
                {unmapped} without a category — their rows will show as problems.
              </span>
            ) : null}
          </div>
        ) : null}
      </Step>

      <Step
        number={3}
        title="Check"
        description="Every row is checked against your catalog. Nothing is added yet."
      >
        {job.status === 'uploaded' ? (
          <div>
            <Button
              onClick={check}
              loading={pending}
              loadingLabel="Checking"
              disabled={columnsChanged}
            >
              Check the file
            </Button>
            {columnsChanged ? (
              <p className="mt-2 text-meta text-ink-muted">Save the columns first.</p>
            ) : null}
          </div>
        ) : (
          <>
            <ul className="grid gap-3 sm:grid-cols-3">
              <li className="rounded-md bg-success-bg p-3 text-success">
                <span className="block text-h3 font-semibold tabular-nums">
                  {job.totals.create}
                </span>
                new product{job.totals.create === 1 ? '' : 's'}
              </li>
              <li className="rounded-md bg-info-bg p-3 text-info">
                <span className="block text-h3 font-semibold tabular-nums">
                  {job.totals.update}
                </span>
                update{job.totals.update === 1 ? '' : 's'} to existing SKUs
              </li>
              <li className="rounded-md bg-danger-bg p-3 text-danger">
                <span className="block text-h3 font-semibold tabular-nums">{job.totals.error}</span>
                row{job.totals.error === 1 ? '' : 's'} with problems
              </li>
            </ul>
            {problems.length > 0 ? (
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-small font-semibold text-ink">Problems to fix</h3>
                  <a
                    href={`/import/${job.id}/errors`}
                    download
                    className={buttonVariants({ variant: 'secondary', size: 'sm' })}
                  >
                    <Download aria-hidden className="size-4" /> Download problems (CSV)
                  </a>
                </div>
                <ol className="max-h-80 divide-y divide-line overflow-y-auto rounded-md border border-line">
                  {problems.map((row) => (
                    <li key={row.rowNumber} className="p-3 text-small">
                      <p className="font-medium text-ink">
                        Row {row.rowNumber}
                        {row.sku ? ` · ${row.sku}` : ''}
                        {row.title ? ` · ${row.title}` : ''}
                      </p>
                      <ul className="mt-1 list-disc pl-5 text-danger">
                        {row.messages.map((message) => (
                          <li key={message}>{message}</li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ol>
                <p className="text-meta text-ink-muted">
                  Fix them in the file and upload it again, or import the rest now and add these
                  later.
                </p>
              </div>
            ) : null}
            {editable ? (
              <div>
                <Button
                  variant="secondary"
                  onClick={check}
                  loading={pending}
                  loadingLabel="Checking"
                >
                  Check again
                </Button>
              </div>
            ) : null}
          </>
        )}
      </Step>

      <Step
        number={4}
        title="Import"
        description="New products arrive as drafts for you to review and publish. Updates change only price, sale price, barcode, weight and stock — names, descriptions and photos you edited stay as they are."
      >
        {job.status === 'completed' ? (
          <Alert tone="success" title="Import finished">
            {job.createdCount} new draft{job.createdCount === 1 ? '' : 's'} and {job.updatedCount}{' '}
            update{job.updatedCount === 1 ? '' : 's'}.{' '}
            <Link
              href="/products?status=draft"
              className="font-semibold underline underline-offset-4"
            >
              Review the new drafts
            </Link>
          </Alert>
        ) : job.status === 'committing' ? (
          <div className="flex flex-col gap-2" aria-live="polite">
            <p className="text-small text-ink">
              Importing… {job.totals.processed} of {importable} rows
            </p>
            <div
              className="h-2 overflow-hidden rounded-full bg-surface-muted"
              role="progressbar"
              aria-label="Import progress"
              aria-valuemin={0}
              aria-valuemax={importable}
              aria-valuenow={job.totals.processed}
            >
              <div
                className="h-full rounded-full bg-accent transition-[width]"
                style={{
                  width: `${Math.max(4, (job.totals.processed / Math.max(1, importable)) * 100)}%`,
                }}
              />
            </div>
            <p className="text-meta text-ink-muted">You can leave this page; it carries on.</p>
          </div>
        ) : job.status === 'failed' ? (
          <Alert tone="error">
            The import stopped. Rows already imported stay; upload the file again for the rest.
          </Alert>
        ) : job.status === 'validated' && importable > 0 ? (
          <div>
            <Button onClick={() => setConfirming(true)} leadingIcon={<CheckCircle2 />}>
              Import {importable} product{importable === 1 ? '' : 's'}
            </Button>
          </div>
        ) : (
          <p className="text-small text-ink-muted">Check the file first.</p>
        )}
      </Step>

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Import ${importable} product${importable === 1 ? '' : 's'}?`}
        description={`${job.totals.create} new draft${job.totals.create === 1 ? '' : 's'} and ${job.totals.update} update${job.totals.update === 1 ? '' : 's'}. ${job.totals.error > 0 ? `${job.totals.error} row${job.totals.error === 1 ? '' : 's'} with problems will be skipped.` : ''}`}
        confirmLabel="Start import"
        loading={pending}
        onConfirm={commit}
      />
    </div>
  );
}
