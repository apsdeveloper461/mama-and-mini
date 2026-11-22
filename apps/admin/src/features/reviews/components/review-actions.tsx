'use client';

import {
  REVIEW_REJECT_REASON_LABELS,
  REVIEW_REJECT_REASONS,
  type AdminReview,
  type ReviewRejectReason,
} from '@mm/contracts';
import { Alert, Button, Checkbox, ConfirmDialog, Field, Select, Textarea, notify } from '@mm/ui';
import { Check, EyeOff, X } from 'lucide-react';
import { useState, useTransition } from 'react';
import { approveReview, rejectReview } from '../server/actions';

/**
 * Approve (with or without photos) or reject a waiting review; take a published one down. Photos
 * are deleted when a review is rejected or published without them, so those steps ask first.
 */
export function ReviewActions({ review }: { review: AdminReview }) {
  const [publishPhotos, setPublishPhotos] = useState(review.photoConsent);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReviewRejectReason | ''>('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const hasPhotos = review.photos.length > 0;
  const unpublish = review.status === 'approved';

  const approve = () =>
    startTransition(async () => {
      setError(null);
      const result = await approveReview(review.id, hasPhotos && publishPhotos);
      if (result.ok) notify.success('Review published');
      else setError(result.error ?? 'Could not publish the review. Try again.');
    });

  const reject = () =>
    startTransition(async () => {
      const result = await rejectReview(review.id, {
        reason: reason as ReviewRejectReason,
        note,
      });
      if (result.ok) {
        setOpen(false);
        notify.success(unpublish ? 'Review taken down' : 'Review rejected');
      } else {
        setErrors(result.fieldErrors ?? {});
        if (result.error) setError(result.error);
      }
    });

  if (review.status === 'rejected') return null;

  return (
    <div className="flex flex-col gap-3">
      {error ? <Alert tone="error">{error}</Alert> : null}
      {review.status === 'pending' && hasPhotos ? (
        review.photoConsent ? (
          <Checkbox
            checked={publishPhotos}
            onCheckedChange={(checked) => setPublishPhotos(checked === true)}
            label="Publish the photos too"
            description="Untick if a photo shows a face, a child, an address or anything else that shouldn't be public. Unpublished photos are deleted."
          />
        ) : (
          <p className="text-meta text-ink-muted">
            The customer didn&rsquo;t agree to show their photos, so only the words are published
            and the photos are deleted.
          </p>
        )
      ) : null}
      <div className="flex flex-wrap gap-2">
        {review.status === 'pending' ? (
          <Button
            size="sm"
            onClick={approve}
            loading={pending && !open}
            leadingIcon={<Check aria-hidden />}
          >
            {hasPhotos && publishPhotos && review.photoConsent ? 'Publish with photos' : 'Publish'}
          </Button>
        ) : null}
        <Button
          size="sm"
          variant="secondary"
          disabled={pending}
          onClick={() => {
            setErrors({});
            setError(null);
            setOpen(true);
          }}
          leadingIcon={unpublish ? <EyeOff aria-hidden /> : <X aria-hidden />}
        >
          {unpublish ? 'Take down' : 'Reject'}
        </Button>
      </div>

      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={unpublish ? 'Take this review down?' : 'Reject this review?'}
        description={`The customer sees it as not published, with the reason you choose.${hasPhotos ? ' Its photos are deleted.' : ''}`}
        confirmLabel={unpublish ? 'Take down' : 'Reject review'}
        tone="danger"
        loading={pending}
        onConfirm={reject}
      >
        <div className="flex flex-col gap-4">
          <Field id={`reject-reason-${review.id}`} label="Reason" required error={errors.reason}>
            <Select
              value={reason}
              onChange={(event) => setReason(event.target.value as ReviewRejectReason)}
            >
              <option value="" disabled>
                Choose a reason
              </option>
              {REVIEW_REJECT_REASONS.map((key) => (
                <option key={key} value={key}>
                  {REVIEW_REJECT_REASON_LABELS[key]}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            id={`reject-note-${review.id}`}
            label="Note for the team"
            optional
            hint="Kept in the audit log; the customer doesn't see it."
            error={errors.note}
          >
            <Textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              rows={2}
              maxLength={300}
            />
          </Field>
        </div>
      </ConfirmDialog>
    </div>
  );
}
