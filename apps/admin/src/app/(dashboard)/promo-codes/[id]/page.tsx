import {
  PROMO_STATUS_LABELS,
  type AdminCategoryList,
  type AdminPromo,
  type AdminPromoRedemptions,
} from '@mm/contracts';
import { StatusPill } from '@mm/ui/server';
import { formatDateTimePK, formatPKR } from '@mm/utils';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PromoEditor } from '@/features/promotions/components/promo-editor';
import { PROMO_STATUS_TONES } from '@/features/promotions/status';
import { ApiError, adminApiOrSignIn } from '@/lib/api';
import { can, getMe } from '@/lib/me';

type Props = { params: Promise<{ id: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function loadPromo(id: string): Promise<AdminPromo> {
  if (!UUID.test(id)) notFound();
  try {
    return await adminApiOrSignIn<AdminPromo>(`/v1/admin/promo-codes/${id}`);
  } catch (error) {
    if (error instanceof ApiError && error.problem.status === 404) notFound();
    throw error;
  }
}

export async function generateMetadata({ params }: Props) {
  const promo = await loadPromo((await params).id);
  return { title: promo.code };
}

export default async function PromoPage({ params }: Props) {
  const { id } = await params;
  const [me, promo, categories, redemptions] = await Promise.all([
    getMe(),
    loadPromo(id),
    adminApiOrSignIn<AdminCategoryList>('/v1/admin/categories'),
    adminApiOrSignIn<AdminPromoRedemptions>(`/v1/admin/promo-codes/${id}/redemptions`),
  ]);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5">
      <div>
        <Link href="/promo-codes" className="text-small text-link underline underline-offset-4">
          Promo codes
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <h1 className="font-mono text-h1 font-semibold break-all text-ink">{promo.code}</h1>
          <StatusPill tone={PROMO_STATUS_TONES[promo.status]}>
            {PROMO_STATUS_LABELS[promo.status]}
          </StatusPill>
        </div>
        <p className="mt-1 text-small text-ink-muted">
          Used {promo.usedCount}
          {promo.maxUses !== null ? ` of ${promo.maxUses}` : ''}{' '}
          {promo.usedCount === 1 ? 'time' : 'times'} · {formatPKR(promo.discountGivenMinor)} given
        </p>
      </div>

      <PromoEditor
        // A saved version re-initialises the form.
        key={`${promo.id}:${promo.version}`}
        promo={promo}
        categories={categories.data}
        canWrite={can(me, 'promo:write')}
      />

      <section aria-labelledby="promo-orders" className="rounded-lg border border-line bg-surface">
        <h2 id="promo-orders" className="border-b border-line p-5 text-h3 font-semibold text-ink">
          Orders with this code
        </h2>
        {redemptions.data.length === 0 ? (
          <p className="p-5 text-small text-ink-muted">No orders yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {redemptions.data.map((use) => (
              <li
                key={use.orderNumber}
                className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-small"
              >
                <span>
                  <Link
                    href={`/orders/${use.orderNumber}`}
                    className="font-medium text-link underline underline-offset-4"
                  >
                    {use.orderNumber}
                  </Link>{' '}
                  <span className="text-ink-muted">
                    · {use.customerName} · {formatDateTimePK(use.createdAt)}
                  </span>
                </span>
                <span className="tabular-nums">
                  {use.released ? (
                    <span className="text-ink-muted">Cancelled, use given back</span>
                  ) : (
                    `−${formatPKR(use.discountMinor)}`
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
