'use client';

import {
  REVIEW_PHOTO_MAX_BYTES,
  REVIEW_PHOTOS_MAX,
  REVIEW_RATING_LABELS,
  type ReviewPhotoUploadRequest,
} from '@mm/contracts';
import { Alert, Button, Checkbox, Field, Input, Textarea, cn, notify } from '@mm/ui';
import { Camera, Star, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition, type FormEvent } from 'react';
import { finishReviewPhoto, sendReview, startReviewPhoto } from '../server/review-actions';

type Photo = {
  id: string;
  name: string;
  preview: string;
  state: 'uploading' | 'ready' | 'failed';
  token?: string;
  error?: string;
};

const TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
const BODY_MAX = 2_000;

/** Upload, then let the API check the photo and strip its metadata. */
async function uploadPhoto(file: File): Promise<{ token: string } | { error: string }> {
  const started = await startReviewPhoto({
    contentType: file.type as ReviewPhotoUploadRequest['contentType'],
    size: file.size,
  });
  if (!started.ok) {
    return { error: started.error ?? Object.values(started.fieldErrors ?? {})[0] ?? 'Try again.' };
  }
  const target = started.data;
  try {
    const response = await fetch(target.uploadUrl, {
      method: target.method,
      headers: target.headers,
      body: file,
    });
    if (!response.ok)
      return { error: 'The photo didn’t upload. Check your connection and try again.' };
  } catch {
    return { error: 'The photo didn’t upload. Check your connection and try again.' };
  }
  const finished = await finishReviewPhoto(target.uploadToken);
  if (!finished.ok) {
    return {
      error: finished.error ?? Object.values(finished.fieldErrors ?? {})[0] ?? 'Try again.',
    };
  }
  return { token: finished.data.photoToken };
}

export function ReviewForm({ orderItemId, title }: { orderItemId: string; title: string }) {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [rating, setRating] = useState(0);
  const [heading, setHeading] = useState('');
  const [body, setBody] = useState('');
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // Free the in-memory previews when the form goes away.
  const previews = useRef<string[]>([]);
  useEffect(() => () => previews.current.forEach((url) => URL.revokeObjectURL(url)), []);

  const update = (id: string, patch: Partial<Photo>) =>
    setPhotos((current) =>
      current.map((photo) => (photo.id === id ? { ...photo, ...patch } : photo)),
    );

  const addFiles = (files: FileList | null) => {
    if (!files) return;
    const room = REVIEW_PHOTOS_MAX - photos.length;
    const chosen = Array.from(files).slice(0, Math.max(0, room));
    if (files.length > room) {
      notify.error(`You can add up to ${REVIEW_PHOTOS_MAX} photos.`);
    }
    for (const file of chosen) {
      const id = crypto.randomUUID();
      const preview = URL.createObjectURL(file);
      previews.current.push(preview);
      const tooBig = file.size > REVIEW_PHOTO_MAX_BYTES;
      const wrongType = !(TYPES as readonly string[]).includes(file.type);
      const problem = wrongType
        ? 'Use a JPEG, PNG or WebP photo.'
        : tooBig
          ? 'Photos can be up to 10 MB.'
          : undefined;
      setPhotos((current) => [
        ...current,
        {
          id,
          name: file.name,
          preview,
          state: problem ? 'failed' : 'uploading',
          error: problem,
        },
      ]);
      if (problem) continue;
      void uploadPhoto(file).then((result) =>
        'token' in result
          ? update(id, { state: 'ready', token: result.token })
          : update(id, { state: 'failed', error: result.error }),
      );
    }
    if (fileInput.current) fileInput.current.value = '';
  };

  const remove = (id: string) => setPhotos((current) => current.filter((photo) => photo.id !== id));

  const uploading = photos.some((photo) => photo.state === 'uploading');
  const ready = photos.filter((photo) => photo.state === 'ready');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const local: Record<string, string> = {};
    if (rating === 0) local.rating = 'Choose a star rating';
    if (body.trim().length < 5) local.body = 'Tell us a little about it (at least 5 characters)';
    if (photos.some((photo) => photo.state === 'failed')) {
      local.photoTokens = 'Remove the photos that didn’t upload, or add them again.';
    }
    if (Object.keys(local).length > 0) {
      setErrors(local);
      // Take the customer to the first thing to fix.
      const first = local.rating
        ? document.querySelector<HTMLInputElement>('input[name="rating"]')
        : local.body
          ? document.getElementById('review-body')
          : document.getElementById('review-photos-button');
      first?.focus();
      return;
    }
    startTransition(async () => {
      const result = await sendReview({
        orderItemId,
        rating,
        title: heading,
        body,
        photoTokens: ready.map((photo) => photo.token!),
        photoConsent: ready.length > 0 && consent,
      });
      if (result.ok) {
        notify.success('Thank you! We’ll publish your review once we’ve checked it.');
        router.push('/account/reviews');
      } else if (result.signedOut) {
        router.push('/account/login?next=/account/reviews');
      } else {
        setErrors(result.fieldErrors ?? {});
        setFormError(result.error ?? null);
      }
    });
  };

  return (
    <form onSubmit={submit} noValidate className="flex max-w-2xl flex-col gap-6">
      {formError ? <Alert tone="error">{formError}</Alert> : null}

      <fieldset aria-describedby={errors.rating ? 'rating-error' : undefined}>
        <legend className="text-small font-medium text-ink">
          How many stars would you give {title}?
        </legend>
        <div className="mt-2 flex items-center gap-3">
          <div className="flex">
            {[1, 2, 3, 4, 5].map((value) => (
              <label key={value} className="cursor-pointer p-1">
                <input
                  type="radio"
                  name="rating"
                  value={value}
                  checked={rating === value}
                  onChange={() => setRating(value)}
                  className="peer sr-only"
                />
                <span className="sr-only">
                  {value} star{value === 1 ? '' : 's'}: {REVIEW_RATING_LABELS[value]}
                </span>
                <Star
                  aria-hidden
                  className={cn(
                    'size-9 rounded-sm peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus',
                    value <= rating ? 'fill-brand-sun text-brand-sun' : 'text-line-strong',
                  )}
                />
              </label>
            ))}
          </div>
          <span aria-hidden className="text-small font-semibold text-ink">
            {rating > 0 ? REVIEW_RATING_LABELS[rating] : ''}
          </span>
        </div>
        {errors.rating ? (
          <p id="rating-error" className="mt-1 text-meta font-medium text-danger">
            {errors.rating}
          </p>
        ) : null}
      </fieldset>

      <Field id="review-title" label="Headline" optional error={errors.title}>
        <Input
          value={heading}
          onChange={(event) => setHeading(event.target.value)}
          maxLength={80}
          placeholder="e.g. Soft and well made"
        />
      </Field>

      <Field
        id="review-body"
        label="Your review"
        required
        error={errors.body}
        hint="What did you like? How did it fit, feel or work? Please don’t include phone numbers, addresses or children’s full names."
      >
        <Textarea
          value={body}
          onChange={(event) => setBody(event.target.value)}
          rows={6}
          maxLength={BODY_MAX}
        />
      </Field>

      <div className="flex flex-col gap-3">
        <div>
          <p className="text-small font-medium text-ink">
            Photos <span className="font-normal text-ink-muted">(optional)</span>
          </p>
          <p className="text-meta text-ink-muted">
            Up to {REVIEW_PHOTOS_MAX}. We remove location and camera details from every photo.
          </p>
        </div>
        {photos.length > 0 ? (
          <ul className="flex flex-wrap gap-3" aria-label="Photos you added">
            {photos.map((photo) => (
              <li key={photo.id} className="flex w-28 flex-col gap-1">
                <div className="relative">
                  {/* A local preview of the file the customer picked. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={photo.preview}
                    alt={`Your photo ${photo.name}`}
                    className={cn(
                      'size-28 rounded-md border border-line object-cover',
                      photo.state !== 'ready' && 'opacity-60',
                    )}
                  />
                  <button
                    type="button"
                    onClick={() => remove(photo.id)}
                    aria-label={`Remove photo ${photo.name}`}
                    className="absolute top-1 right-1 grid size-8 place-items-center rounded-full bg-surface text-ink shadow"
                  >
                    <X aria-hidden className="size-4" />
                  </button>
                </div>
                <p
                  className={cn(
                    'text-meta',
                    photo.state === 'failed' ? 'text-danger' : 'text-ink-muted',
                  )}
                  aria-live="polite"
                >
                  {photo.state === 'uploading'
                    ? 'Uploading…'
                    : photo.state === 'ready'
                      ? 'Added'
                      : photo.error}
                </p>
              </li>
            ))}
          </ul>
        ) : null}
        {photos.length < REVIEW_PHOTOS_MAX ? (
          <div>
            <input
              ref={fileInput}
              type="file"
              accept={TYPES.join(',')}
              multiple
              className="sr-only"
              id="review-photos"
              onChange={(event) => addFiles(event.target.files)}
            />
            <Button
              type="button"
              variant="secondary"
              leadingIcon={<Camera aria-hidden />}
              id="review-photos-button"
              onClick={() => fileInput.current?.click()}
            >
              Add photos
            </Button>
          </div>
        ) : null}
        {errors.photoTokens ? (
          <p className="text-meta font-medium text-danger">{errors.photoTokens}</p>
        ) : null}
        {ready.length > 0 ? (
          <div className="flex flex-col gap-1">
            <Checkbox
              checked={consent}
              onCheckedChange={(checked) => setConsent(checked === true)}
              label="Show my photos with my review on the website"
              description="I took these photos, and they don’t show anyone who wouldn’t want to be on the site, or personal details like an address."
            />
            {errors.photoConsent ? (
              <p className="text-meta font-medium text-danger">{errors.photoConsent}</p>
            ) : null}
          </div>
        ) : null}
      </div>

      <p className="text-meta text-ink-muted">
        Your first name and city are shown with your review. We check every review before publishing
        it.
      </p>
      <div>
        <Button
          type="submit"
          size="lg"
          loading={pending}
          disabled={uploading}
          loadingLabel="Sending your review…"
        >
          {uploading ? 'Waiting for photos…' : 'Send review'}
        </Button>
      </div>
    </form>
  );
}
