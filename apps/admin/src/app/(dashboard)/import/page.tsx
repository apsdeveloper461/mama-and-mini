import type { ImportJobList } from '@mm/contracts';
import { StatusPill } from '@mm/ui/server';
import { formatDateTimePK } from '@mm/utils';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { UploadCard } from '@/features/imports/components/upload-card';
import { adminApiOrSignIn } from '@/lib/api';
import { can, getMe } from '@/lib/me';

export const metadata = { title: 'Import products' };

const STATUS: Record<ImportJobList['data'][number]['status'], string> = {
  uploaded: 'Not checked',
  validating: 'Checking',
  validated: 'Checked',
  committing: 'Importing',
  completed: 'Imported',
  failed: 'Failed',
};

export default async function ImportPage() {
  const me = await getMe();
  if (!can(me, 'product:import')) redirect('/products');
  const imports = await adminApiOrSignIn<ImportJobList>('/v1/admin/imports');

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-5">
      <div>
        <h1 className="text-h1 font-semibold text-ink">Import products</h1>
        <p className="mt-1 text-small text-ink-muted">
          Add or update many products at once from a supplier CSV, such as an HHC export.
        </p>
      </div>

      <UploadCard />

      {imports.data.length > 0 ? (
        <section
          aria-labelledby="recent-imports"
          className="rounded-lg border border-line bg-surface p-5"
        >
          <h2 id="recent-imports" className="text-h3 font-semibold text-ink">
            Recent imports
          </h2>
          <ul className="mt-3 flex flex-col divide-y divide-line">
            {imports.data.map((job) => (
              <li key={job.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <Link
                    href={`/import/${job.id}`}
                    className="font-medium break-all text-ink underline-offset-4 hover:underline"
                  >
                    {job.fileName}
                  </Link>
                  <p className="text-caption text-ink-muted">
                    {formatDateTimePK(new Date(job.createdAt))}
                    {job.status === 'completed'
                      ? ` · ${job.createdCount} new, ${job.updatedCount} updated`
                      : ''}
                  </p>
                </div>
                <StatusPill
                  tone={
                    job.status === 'completed'
                      ? 'success'
                      : job.status === 'failed'
                        ? 'danger'
                        : 'neutral'
                  }
                >
                  {STATUS[job.status]}
                </StatusPill>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
