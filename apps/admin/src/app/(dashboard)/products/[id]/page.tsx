import type { AdminCategoryList, AdminProduct } from '@mm/contracts';
import { notFound } from 'next/navigation';
import { ProductEditor } from '@/features/catalog/components/product-editor';
import { ApiError, adminApiOrSignIn } from '@/lib/api';
import { can, getMe } from '@/lib/me';

type Props = { params: Promise<{ id: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function loadProduct(id: string): Promise<AdminProduct> {
  if (!UUID.test(id)) notFound();
  try {
    return await adminApiOrSignIn<AdminProduct>(`/v1/admin/products/${id}`);
  } catch (error) {
    if (error instanceof ApiError && error.problem.status === 404) notFound();
    throw error;
  }
}

export async function generateMetadata({ params }: Props) {
  const product = await loadProduct((await params).id);
  return { title: product.title };
}

export default async function ProductPage({ params }: Props) {
  const { id } = await params;
  const [me, product, categories] = await Promise.all([
    getMe(),
    loadProduct(id),
    adminApiOrSignIn<AdminCategoryList>('/v1/admin/categories'),
  ]);
  return (
    <ProductEditor
      // A new version from the server (e.g. after a status change) re-initialises the editor.
      key={`${product.id}:${product.version}`}
      product={product}
      categories={categories.data}
      canWrite={can(me, 'product:write')}
      canPublish={can(me, 'product:publish')}
    />
  );
}
