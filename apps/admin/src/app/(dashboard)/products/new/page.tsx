import type { AdminCategoryList } from '@mm/contracts';
import { redirect } from 'next/navigation';
import { ProductEditor } from '@/features/catalog/components/product-editor';
import { adminApiOrSignIn } from '@/lib/api';
import { can, getMe } from '@/lib/me';

export const metadata = { title: 'New product' };

export default async function NewProductPage() {
  const [me, categories] = await Promise.all([
    getMe(),
    adminApiOrSignIn<AdminCategoryList>('/v1/admin/categories'),
  ]);
  if (!can(me, 'product:write')) redirect('/products');
  return (
    <ProductEditor
      product={null}
      categories={categories.data}
      canWrite
      canPublish={can(me, 'product:publish')}
    />
  );
}
