'use client';

import { IMPORT_MAX_BYTES, IMPORT_MAX_ROWS } from '@mm/contracts';
import { Alert, Button } from '@mm/ui';
import { FileSpreadsheet } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useId, useRef, useState, type DragEvent } from 'react';
import { putFile } from '@/lib/upload';
import { createImport, requestImportUpload } from '../server/actions';

/** Step 1: choose or drop the supplier's CSV export. */
export function UploadCard() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const hintId = useId();
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const upload = async (file: File) => {
    setError(null);
    if (!/\.csv$/i.test(file.name)) {
      return setError('Choose a .csv file. In Excel: File → Save As → CSV UTF-8.');
    }
    if (file.size > IMPORT_MAX_BYTES) return setError('Import files can be up to 10 MB.');
    setProgress(0);
    const target = await requestImportUpload(file.size);
    if (!target.ok) {
      setProgress(null);
      return setError(target.error ?? 'Could not start the upload.');
    }
    try {
      // Always sent as text/csv: Windows often labels .csv files as Excel documents.
      await putFile(target.data, new Blob([file], { type: 'text/csv' }), (ratio) =>
        setProgress(ratio * 0.8),
      );
    } catch {
      setProgress(null);
      return setError('The upload was interrupted. Check your connection and try again.');
    }
    setProgress(0.9);
    const job = await createImport(target.data.uploadToken, file.name);
    if (!job.ok) {
      setProgress(null);
      return setError(job.fieldErrors?.file ?? job.error ?? 'We could not read this file.');
    }
    router.push(`/import/${job.data.id}`);
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files[0];
    if (file) void upload(file);
  };

  return (
    <section
      aria-labelledby="upload-heading"
      className="rounded-lg border border-line bg-surface p-5"
    >
      <h2 id="upload-heading" className="text-h3 font-semibold text-ink">
        Upload a CSV
      </h2>
      <p className="mt-1 text-small text-ink-muted">
        One row per product, with a header row. Up to {IMPORT_MAX_ROWS.toLocaleString()} rows and 10
        MB. Nothing is added until you check the file and confirm.
      </p>
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`mt-4 flex flex-col items-center gap-3 rounded-md border-2 border-dashed p-6 text-center ${
          dragging ? 'border-action bg-mini' : 'border-line-strong'
        }`}
      >
        <FileSpreadsheet aria-hidden className="size-8 text-ink-muted" />
        <p id={hintId} className="text-small text-ink-muted">
          Drag the file here, or choose it.
        </p>
        <Button
          variant="secondary"
          onClick={() => inputRef.current?.click()}
          loading={progress !== null}
          loadingLabel="Uploading"
          aria-describedby={hintId}
        >
          Choose CSV file
        </Button>
        <input
          ref={inputRef}
          type="file"
          accept=".csv,text/csv"
          hidden
          aria-label="Import file"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void upload(file);
            event.target.value = '';
          }}
        />
        {progress !== null ? (
          <div
            className="h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-surface-muted"
            role="progressbar"
            aria-label="Uploading the file"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
          >
            <div
              className="h-full rounded-full bg-accent transition-[width]"
              style={{ width: `${Math.max(5, progress * 100)}%` }}
            />
          </div>
        ) : null}
      </div>
      {error ? (
        <Alert tone="error" className="mt-3">
          {error}
        </Alert>
      ) : null}
    </section>
  );
}
