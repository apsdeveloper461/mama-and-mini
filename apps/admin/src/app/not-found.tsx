import { Button } from '@mm/ui';
import { EmptyState } from '@mm/ui/server';
import Link from 'next/link';

export const metadata = { title: 'Not found' };

export default function NotFound() {
  return (
    <div className="grid min-h-dvh place-items-center p-6">
      <EmptyState
        title="This page doesn't exist"
        description="Check the address, or head back to the overview."
        action={
          <Button asChild>
            <Link href="/">Go to overview</Link>
          </Button>
        }
      />
    </div>
  );
}
