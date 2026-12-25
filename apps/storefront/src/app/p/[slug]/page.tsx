import { AGE_GROUP_LABELS, type StoreProductDetail, type StoreReviewPage } from '@mm/contracts';
import { Accordion, AccordionItem } from '@mm/ui';
import { Badge, Breadcrumb, Rating } from '@mm/ui/server';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import { RiseText } from '@/components/motion/rise-text';
import { ProductRow } from '@/features/catalog/components/product-row';
import { findRedirect } from '@/features/catalog/server/catalog-data';
import { BuyBox } from '@/features/product/components/buy-box';
import { WishlistButton } from '@/features/account/components/wishlist-button';
import { DeliveryEstimate } from '@/features/product/components/delivery-estimate';
import { ProductGallery } from '@/features/product/components/product-gallery';
import { ProductProvider } from '@/features/product/components/product-provider';
import { getCities, getProduct } from '@/features/product/server/product-data';
import { ProductReviews } from '@/features/reviews/components/product-reviews';
import { getProductReviews } from '@/features/reviews/server/review-data';
import { JsonLd, breadcrumbData } from '@/lib/seo';
import { site, whatsappHref } from '@/lib/site';
import { getSite } from '@/lib/store-data';
import { enabledTrustClaims } from '@/lib/trust';

type Props = { params: Promise<{ slug: string }> };

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** The product, or a 301 (renamed, or taken off sale and sent to its category), or a 404. */
async function loadProduct(slug: string): Promise<StoreProductDetail> {
  if (!SLUG.test(slug) || slug.length > 120) notFound();
  const product = await getProduct(slug);
  if (product) return product;
  const movedTo = await findRedirect(`/p/${slug}`);
  if (movedTo) permanentRedirect(movedTo);
  notFound();
}

function plainDescription(product: StoreProductDetail): string {
  if (product.seoDescription) return product.seoDescription;
  if (product.shortDescription) return product.shortDescription;
  const text = (product.descriptionHtml ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
  return text
    ? text.slice(0, 155)
    : `${product.title} at ${site.name}: cash on delivery across Pakistan.`;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const product = await loadProduct((await params).slug);
  const image = product.images[0];
  return {
    title: product.seoTitle ?? product.title,
    description: plainDescription(product),
    alternates: { canonical: `/p/${product.slug}` },
    openGraph: {
      type: 'website',
      title: product.title,
      images: image
        ? [{ url: image.url, width: image.width, height: image.height, alt: image.alt }]
        : [],
    },
  };
}

/** schema.org Product with one Offer per price point (docs/PLAN.md §13 SEO). */
function productData(product: StoreProductDetail, url: string, reviews: StoreReviewPage) {
  const prices = product.variants.map((variant) => variant.priceMinor / 100);
  const inStock = product.variants.some((variant) => variant.inStock);
  const availability = `https://schema.org/${inStock ? 'InStock' : 'OutOfStock'}`;
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.title,
    url,
    description: plainDescription(product),
    image: product.images.map((image) => image.url),
    ...(product.brand ? { brand: { '@type': 'Brand', name: product.brand } } : {}),
    // Only real, approved reviews from delivered orders (Google requires them to be genuine).
    ...(reviews.summary.count > 0 && reviews.summary.average !== null
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: reviews.summary.average.toFixed(1),
            reviewCount: reviews.summary.count,
            bestRating: 5,
            worstRating: 1,
          },
          review: reviews.data.slice(0, 3).map((review) => ({
            '@type': 'Review',
            reviewRating: { '@type': 'Rating', ratingValue: review.rating, bestRating: 5 },
            author: { '@type': 'Person', name: review.displayName },
            datePublished: review.createdAt.slice(0, 10),
            reviewBody: review.body,
          })),
        }
      : {}),
    offers:
      low === high
        ? {
            '@type': 'Offer',
            url,
            price: low.toFixed(2),
            priceCurrency: 'PKR',
            availability,
            itemCondition: 'https://schema.org/NewCondition',
          }
        : {
            '@type': 'AggregateOffer',
            url,
            lowPrice: low.toFixed(2),
            highPrice: high.toFixed(2),
            offerCount: product.variants.length,
            priceCurrency: 'PKR',
            availability,
          },
  };
}

/**
 * Product page (docs/PLAN.md §5.4): photos and the buy box side by side from laptop width, stacked
 * on phones; then description, details and delivery; then related products.
 */
export default async function ProductPage({ params }: Props) {
  const product = await loadProduct((await params).slug);
  const [siteData, cities, reviews] = await Promise.all([
    getSite(),
    getCities(),
    getProductReviews(product.id, product.slug),
  ]);
  const url = new URL(`/p/${product.slug}`, site.url).toString();
  const claims = enabledTrustClaims(siteData.trustClaims);
  const parent = product.breadcrumb[product.breadcrumb.length - 1];
  const kids = product.category?.audience === 'mini';

  return (
    <>
      <JsonLd data={productData(product, url, reviews)} />
      {product.breadcrumb.length > 0 ? (
        <JsonLd
          data={breadcrumbData([
            { name: 'Home', path: '/' },
            ...product.breadcrumb.map((step) => ({ name: step.name, path: `/c/${step.path}` })),
            { name: product.title, path: `/p/${product.slug}` },
          ])}
        />
      ) : null}

      <ProductProvider product={product}>
        <div className="container-wide pt-4 pb-12 lg:pt-6">
          {parent ? (
            <Link
              href={`/c/${parent.path}`}
              className="inline-flex min-h-11 items-center gap-1 text-small font-medium text-link underline-offset-4 hover:underline lg:hidden"
            >
              <span aria-hidden>‹</span> {parent.name}
            </Link>
          ) : null}
          <Breadcrumb
            className="hidden lg:block"
            linkComponent={Link}
            items={[
              { label: 'Home', href: '/' },
              ...product.breadcrumb.map((step) => ({ label: step.name, href: `/c/${step.path}` })),
              { label: product.title },
            ]}
          />

          <div className="mt-3 grid gap-8 lg:mt-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-12">
            <ProductGallery />

            <div className="flex flex-col gap-4 lg:sticky lg:top-24 lg:self-start">
              <div>
                {product.isBestseller || product.isNew ? (
                  <div className="mb-2 flex gap-2">
                    {product.isBestseller ? <Badge tone="bestseller">Bestseller</Badge> : null}
                    {product.isNew ? <Badge tone="new">New</Badge> : null}
                  </div>
                ) : null}
                <h1
                  className={`overflow-clip pb-1 text-[clamp(1.875rem,3.5vw,2.75rem)] leading-[1.05] text-ink ${kids ? 'font-kids font-semibold' : 'font-display'}`}
                >
                  {/* Re-keyed so the heading settles in again when moving between products. */}
                  <RiseText key={product.id} text={product.title} />
                </h1>
                {product.brand ? (
                  <p className="mt-1 text-small text-ink-muted">by {product.brand}</p>
                ) : null}
                {reviews.summary.count > 0 && reviews.summary.average !== null ? (
                  <a
                    href="#reviews"
                    className="mt-2 inline-flex min-h-11 items-center gap-2 underline-offset-4 hover:underline"
                  >
                    <Rating value={reviews.summary.average} count={reviews.summary.count} />
                    <span className="sr-only">Read the reviews</span>
                  </a>
                ) : null}
                {product.shortDescription ? (
                  <p className="mt-3 text-body text-ink-muted">{product.shortDescription}</p>
                ) : null}
              </div>

              <BuyBox whatsappBase={whatsappHref()} productUrl={url} />
              <WishlistButton productId={product.id} title={product.title} />
              <DeliveryEstimate cities={cities} />

              {claims.length > 0 ? (
                <ul aria-label="Why shop with Mama & Mini" className="grid grid-cols-2 gap-3">
                  {claims.map(({ key, title, detail, href, icon: Icon }) => (
                    <li key={key}>
                      <Link
                        href={href}
                        className="group flex items-start gap-2 rounded-lg border border-transparent p-2 transition-[border-color,background-color,transform] duration-200 hover:-translate-y-0.5 hover:border-line hover:bg-surface"
                      >
                        <Icon aria-hidden className="mt-0.5 size-5 shrink-0 text-success" />
                        <span className="flex flex-col">
                          <span className="text-small font-medium text-ink group-hover:underline">
                            {title}
                          </span>
                          <span className="text-meta text-ink-muted">{detail}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </div>

          <div className="mt-10 max-w-3xl lg:mt-14">
            <Accordion type="multiple" defaultValue={['description']}>
              {product.descriptionHtml ? (
                <AccordionItem value="description" title="Description">
                  <div
                    className="text-body text-ink [&_li]:mb-1 [&_p]:mb-3 [&_ul]:mb-3 [&_ul]:list-disc [&_ul]:pl-5"
                    // Rendered by the API from plain text with every character escaped.
                    dangerouslySetInnerHTML={{ __html: product.descriptionHtml }}
                  />
                </AccordionItem>
              ) : null}
              <AccordionItem value="details" title="Details">
                <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-small">
                  {product.ageGroups.length > 0 ? (
                    <>
                      <dt className="text-ink-muted">Suitable for</dt>
                      <dd className="text-ink">
                        {product.ageGroups
                          .map(
                            (age) =>
                              `${AGE_GROUP_LABELS[age].label} (${AGE_GROUP_LABELS[age].range})`,
                          )
                          .join(', ')}
                      </dd>
                    </>
                  ) : null}
                  {product.brand ? (
                    <>
                      <dt className="text-ink-muted">Brand</dt>
                      <dd className="text-ink">{product.brand}</dd>
                    </>
                  ) : null}
                  {parent ? (
                    <>
                      <dt className="text-ink-muted">Category</dt>
                      <dd>
                        <Link
                          href={`/c/${parent.path}`}
                          className="text-link underline underline-offset-4"
                        >
                          {parent.name}
                        </Link>
                      </dd>
                    </>
                  ) : null}
                  {product.options.map((option) => (
                    <div key={option.name} className="contents">
                      <dt className="text-ink-muted">{option.name}</dt>
                      <dd className="text-ink">{option.values.join(', ')}</dd>
                    </div>
                  ))}
                </dl>
              </AccordionItem>
              <AccordionItem value="delivery" title="Delivery, returns and cash on delivery">
                <ol className="flex list-decimal flex-col gap-2 pl-5 text-small text-ink">
                  <li>Place your order online or on WhatsApp. No card needed.</li>
                  <li>We call or message you to confirm it before we pack.</li>
                  <li>Pay in cash when it arrives at your door.</li>
                </ol>
                <p className="mt-3 text-small">
                  Read more about{' '}
                  <Link href="/delivery" className="text-link underline underline-offset-4">
                    delivery
                  </Link>
                  ,{' '}
                  <Link href="/returns" className="text-link underline underline-offset-4">
                    returns
                  </Link>{' '}
                  and{' '}
                  <Link href="/cash-on-delivery" className="text-link underline underline-offset-4">
                    cash on delivery
                  </Link>
                  .
                </p>
              </AccordionItem>
            </Accordion>

            <ProductReviews productId={product.id} slug={product.slug} reviews={reviews} />
          </div>
        </div>
      </ProductProvider>

      <ProductRow
        id="related-heading"
        title="You may also like"
        products={product.related}
        action={parent ? { label: 'See more', href: `/c/${parent.path}` } : undefined}
      />
    </>
  );
}
