import type { AdminCategoryList } from '@mm/contracts';
import { CategoryManager } from '@/features/catalog/components/category-manager';
import { adminApiOrSignIn } from '@/lib/api';
import { can, getMe } from '@/lib/me';

export const metadata = { title: 'Categories' };

export default async function CategoriesPage() {
  const [me, categories] = await Promise.all([
    getMe(),
    adminApiOrSignIn<AdminCategoryList>('/v1/admin/categories'),
  ]);
  return (
    <div className="mx-auto max-w-5xl">
      <CategoryManager categories={categories.data} canEdit={can(me, 'catalog:structure')} />
    </div>
  );
}
