import type { AdminCategoryList, ImportJob, ImportRowList } from '@mm/contracts';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ImportWizard } from '@/features/imports/components/import-wizard';
import { ApiError, adminApiOrSignIn } from '@/lib/api';
import { can, getMe } from '@/lib/me';

type Props = { params: Promise<{ id: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const metadata = { title: 'Import' };

export default async function ImportJobPage({ params }: Props) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const me = await getMe();
  if (!can(me, 'product:import')) redirect('/products');

  let job: ImportJob;
  try {
    job = await adminApiOrSignIn<ImportJob>(`/v1/admin/imports/${id}`);
  } catch (error) {
    if (error instanceof ApiError && error.problem.status === 404) notFound();
    throw error;
  }
  const [categories, problems] = await Promise.all([
    adminApiOrSignIn<AdminCategoryList>('/v1/admin/categories'),
    job.totals.error > 0
      ? adminApiOrSignIn<ImportRowList>(`/v1/admin/imports/${id}/rows?outcome=error&pageSize=50`)
      : Promise.resolve(null),
  ]);

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <div>
        <Link
          href="/import"
          className="inline-flex min-h-11 items-center gap-1 text-small text-ink-muted hover:text-ink"
        >
          <ArrowLeft aria-hidden className="size-4" /> Imports
        </Link>
        <h1 className="text-h1 font-semibold text-ink">Import products</h1>
      </div>
      <ImportWizard
        initialJob={job}
        categories={categories.data}
        initialProblems={problems?.data ?? []}
      />
    </div>
  );
}
