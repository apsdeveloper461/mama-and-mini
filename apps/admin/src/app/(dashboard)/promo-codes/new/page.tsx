import type { AdminCategoryList } from '@mm/contracts';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { PromoEditor } from '@/features/promotions/components/promo-editor';
import { adminApiOrSignIn } from '@/lib/api';
import { can, getMe } from '@/lib/me';

export const metadata = { title: 'New promo code' };

export default async function NewPromoPage() {
  const [me, categories] = await Promise.all([
    getMe(),
    adminApiOrSignIn<AdminCategoryList>('/v1/admin/categories'),
  ]);
  if (!can(me, 'promo:write')) redirect('/promo-codes');
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5">
      <div>
        <Link href="/promo-codes" className="text-small text-link underline underline-offset-4">
          Promo codes
        </Link>
        <h1 className="mt-1 text-h1 font-semibold text-ink">New promo code</h1>
      </div>
      <PromoEditor promo={null} categories={categories.data} canWrite />
    </div>
  );
}
