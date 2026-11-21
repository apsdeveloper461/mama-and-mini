'use client';

import { Button, ErrorState } from '@mm/ui';
import Link from 'next/link';

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="container-page py-12">
      <ErrorState
        onRetry={reset}
        reference={error.digest}
        extraAction={
          <Button asChild variant="secondary">
            <Link href="/">Go to the homepage</Link>
          </Button>
        }
      />
    </div>
  );
}
