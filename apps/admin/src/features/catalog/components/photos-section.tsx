'use client';

import {
  PRODUCT_IMAGES_MAX,
  PRODUCT_IMAGE_MAX_BYTES,
  PRODUCT_IMAGE_TYPES,
  type ImageUploadTarget,
  type ProductImage,
} from '@mm/contracts';
import { Alert, Badge, Button, ConfirmDialog, IconButton, Input, notify } from '@mm/ui';
import { ArrowLeft, ArrowRight, ImagePlus, Star, Trash2, X } from 'lucide-react';
import { useId, useRef, useState, useTransition, type DragEvent } from 'react';
import {
  addProductImage,
  removeProductImage,
  reorderProductImages,
  requestImageUpload,
  updateProductImage,
} from '../server/product-actions';

type Upload = { key: string; name: string; progress: number; error?: string };

const ACCEPT = PRODUCT_IMAGE_TYPES.join(',');

/** PUTs the file straight to storage, reporting progress (fetch can't report upload progress). */
function putFile(target: ImageUploadTarget, file: File, onProgress: (ratio: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(target.method, target.uploadUrl);
    for (const [name, value] of Object.entries(target.headers)) xhr.setRequestHeader(name, value);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`HTTP ${xhr.status}`));
    xhr.onerror = () => reject(new Error('network'));
    xhr.send(file);
  });
}

function problemFor(file: File): string | null {
  if (!(PRODUCT_IMAGE_TYPES as readonly string[]).includes(file.type)) {
    return 'Use a JPEG, PNG or WebP photo.';
  }
  if (file.size > PRODUCT_IMAGE_MAX_BYTES) return 'Photos can be up to 10 MB.';
  return null;
}

/**
 * Product photos (docs/PLAN.md §5.5): drop or choose files, see progress, describe each photo
 * (alt text is required), reorder with buttons — no drag needed — and pick the main photo.
 */
export function PhotosSection({
  productId,
  productTitle,
  initialImages,
  canWrite,
}: {
  productId: string;
  productTitle: string;
  initialImages: ProductImage[];
  canWrite: boolean;
}) {
  const [images, setImages] = useState(initialImages);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [alts, setAlts] = useState<Record<string, string>>(() =>
    Object.fromEntries(initialImages.map((image) => [image.id, image.altText])),
  );
  const [altErrors, setAltErrors] = useState<Record<string, string>>({});
  const [removing, setRemoving] = useState<ProductImage | null>(null);
  const [dragging, setDragging] = useState(false);
  const [pending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);
  const hintId = useId();

  const room = PRODUCT_IMAGES_MAX - images.length - uploads.filter((u) => !u.error).length;
  const patchUpload = (key: string, patch: Partial<Upload>) =>
    setUploads((current) => current.map((u) => (u.key === key ? { ...u, ...patch } : u)));

  const uploadOne = async (file: File, position: number) => {
    const key = `${file.name}-${file.size}-${Math.random().toString(36).slice(2)}`;
    setUploads((current) => [...current, { key, name: file.name, progress: 0 }]);
    const problem = problemFor(file);
    if (problem) return patchUpload(key, { error: problem });

    const target = await requestImageUpload(productId, {
      contentType: file.type as (typeof PRODUCT_IMAGE_TYPES)[number],
      size: file.size,
    });
    if (!target.ok)
      return patchUpload(key, { error: target.error ?? 'Could not start the upload.' });
    try {
      await putFile(target.data, file, (progress) =>
        patchUpload(key, { progress: progress * 0.9 }),
      );
    } catch {
      return patchUpload(key, { error: 'The upload was interrupted. Check your connection.' });
    }
    // A starting description staff can refine; numbered so photos don't all sound the same.
    const altText = position === 0 ? productTitle : `${productTitle}, photo ${position + 1}`;
    const added = await addProductImage(productId, target.data.uploadToken, altText);
    if (!added.ok) {
      return patchUpload(key, {
        error: added.fieldErrors?.file ?? added.error ?? 'We could not use this photo.',
      });
    }
    setImages((current) => [...current, added.data]);
    setAlts((current) => ({ ...current, [added.data.id]: added.data.altText }));
    setUploads((current) => current.filter((u) => u.key !== key));
  };

  const addFiles = (files: FileList | File[]) => {
    const list = [...files].slice(0, Math.max(0, room));
    if (files.length > list.length) {
      notify.info(`A product can have up to ${PRODUCT_IMAGES_MAX} photos.`);
    }
    const start = images.length + uploads.filter((u) => !u.error).length;
    // One at a time keeps phones responsive and the order predictable.
    void list.reduce(
      (chain, file, index) => chain.then(() => uploadOne(file, start + index)),
      Promise.resolve(),
    );
  };

  const move = (index: number, to: number) => {
    const order = [...images];
    const [moved] = order.splice(index, 1);
    order.splice(to, 0, moved!);
    const previous = images;
    setImages(order);
    startTransition(async () => {
      const result = await reorderProductImages(
        productId,
        order.map((image) => image.id),
      );
      if (result.ok) setImages(result.data);
      else {
        setImages(previous);
        notify.error(result.error ?? 'Could not change the order.');
      }
    });
  };

  const saveAlt = (image: ProductImage) => {
    const altText = (alts[image.id] ?? '').trim();
    if (altText === image.altText) return;
    startTransition(async () => {
      const result = await updateProductImage(productId, image.id, altText);
      if (result.ok) {
        setImages((current) => current.map((i) => (i.id === image.id ? result.data : i)));
        setAltErrors(({ [image.id]: _, ...rest }) => rest);
      } else setAltErrors((e) => ({ ...e, [image.id]: result.error ?? 'Could not save.' }));
    });
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    if (canWrite && event.dataTransfer.files.length > 0) addFiles(event.dataTransfer.files);
  };

  return (
    <div className="flex flex-col gap-4">
      <p aria-live="polite" className="min-h-5 text-meta text-ink-muted">
        {pending ? 'Saving changes…' : ''}
      </p>
      {images.length === 0 && uploads.length === 0 ? (
        <p className="text-small text-ink-muted">
          No photos yet. The first photo is the one customers see in lists.
        </p>
      ) : null}

      {images.length > 0 ? (
        <ol className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {images.map((image, index) => (
            <li key={image.id} className="flex flex-col gap-2 rounded-md border border-line p-3">
              <div className="relative overflow-hidden rounded-md bg-surface-muted">
                {/* Renditions are already sized WebP files; the API picks them, not next/image. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={image.renditions.find((r) => r.width >= 640)?.url ?? image.url}
                  alt={image.altText}
                  width={image.width}
                  height={image.height}
                  loading="lazy"
                  className="aspect-square w-full object-cover"
                />
                {index === 0 ? (
                  <Badge tone="mama" className="absolute top-2 left-2">
                    <Star aria-hidden className="size-3.5" /> Main photo
                  </Badge>
                ) : null}
              </div>
              <label className="flex flex-col gap-1 text-small font-medium text-ink">
                Description for screen readers
                <Input
                  value={alts[image.id] ?? ''}
                  onChange={(e) => setAlts((a) => ({ ...a, [image.id]: e.target.value }))}
                  onBlur={() => saveAlt(image)}
                  onKeyDown={(event) => {
                    // Enter saves this description instead of submitting the whole product form.
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      event.currentTarget.blur();
                    }
                  }}
                  disabled={!canWrite}
                  aria-invalid={altErrors[image.id] ? true : undefined}
                  density="compact"
                />
                {altErrors[image.id] ? (
                  <span className="text-meta text-danger">{altErrors[image.id]}</span>
                ) : null}
              </label>
              {canWrite ? (
                <div className="flex items-center gap-1">
                  <IconButton
                    label={`Move photo ${index + 1} earlier`}
                    variant="ghost"
                    disabled={index === 0 || pending}
                    onClick={() => move(index, index - 1)}
                  >
                    <ArrowLeft />
                  </IconButton>
                  <IconButton
                    label={`Move photo ${index + 1} later`}
                    variant="ghost"
                    disabled={index === images.length - 1 || pending}
                    onClick={() => move(index, index + 1)}
                  >
                    <ArrowRight />
                  </IconButton>
                  {index > 0 ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={pending}
                      onClick={() => move(index, 0)}
                    >
                      Make main
                    </Button>
                  ) : null}
                  <IconButton
                    label={`Remove photo ${index + 1}`}
                    variant="ghost"
                    className="ml-auto text-danger"
                    disabled={pending}
                    onClick={() => setRemoving(image)}
                  >
                    <Trash2 />
                  </IconButton>
                </div>
              ) : null}
            </li>
          ))}
        </ol>
      ) : null}

      {uploads.length > 0 ? (
        <ul className="flex flex-col gap-2" aria-live="polite">
          {uploads.map((upload) => (
            <li key={upload.key} className="rounded-md border border-line p-3 text-small">
              <div className="flex items-center justify-between gap-3">
                <span className="truncate font-medium text-ink">{upload.name}</span>
                {upload.error ? (
                  <IconButton
                    label={`Dismiss ${upload.name}`}
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => setUploads((u) => u.filter((x) => x.key !== upload.key))}
                  >
                    <X />
                  </IconButton>
                ) : (
                  <span className="text-ink-muted tabular-nums">
                    {upload.progress < 0.9
                      ? `${Math.round(upload.progress * 100)}%`
                      : 'Processing…'}
                  </span>
                )}
              </div>
              {upload.error ? (
                <Alert tone="error" className="mt-2">
                  {upload.error}
                </Alert>
              ) : (
                <div
                  className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-muted"
                  role="progressbar"
                  aria-label={`Uploading ${upload.name}`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(upload.progress * 100)}
                >
                  <div
                    className="h-full rounded-full bg-accent transition-[width]"
                    style={{ width: `${Math.max(5, upload.progress * 100)}%` }}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : null}

      {canWrite && room > 0 ? (
        <div
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={`flex flex-col items-center gap-3 rounded-md border-2 border-dashed p-6 text-center ${
            dragging ? 'border-accent bg-mama' : 'border-line-strong'
          }`}
        >
          <ImagePlus aria-hidden className="size-8 text-ink-muted" />
          <p className="text-small text-ink-muted" id={hintId}>
            Drag photos here, or choose them. JPEG, PNG or WebP, up to 10 MB, at least 400 px.
            {` ${room} more allowed.`}
          </p>
          <Button
            variant="secondary"
            onClick={() => inputRef.current?.click()}
            aria-describedby={hintId}
          >
            Choose photos
          </Button>
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT}
            multiple
            hidden
            aria-label="Add product photos"
            onChange={(event) => {
              if (event.target.files) addFiles(event.target.files);
              event.target.value = '';
            }}
          />
        </div>
      ) : null}

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => (open ? undefined : setRemoving(null))}
        title="Remove this photo?"
        description="It disappears from the store straight away."
        confirmLabel="Remove photo"
        tone="danger"
        loading={pending}
        onConfirm={() => {
          if (!removing) return;
          const target = removing;
          startTransition(async () => {
            const result = await removeProductImage(productId, target.id);
            if (result.ok) {
              setImages((current) => current.filter((i) => i.id !== target.id));
              setRemoving(null);
            } else notify.error(result.error ?? 'Could not remove the photo.');
          });
        }}
      />
    </div>
  );
}
