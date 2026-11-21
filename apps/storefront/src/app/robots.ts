import type { MetadataRoute } from 'next';
import { previewContent } from '@/lib/env';
import { site } from '@/lib/site';

/** Private flows are never indexed; preview deployments are not indexed at all. */
export default function robots(): MetadataRoute.Robots {
  if (previewContent) return { rules: { userAgent: '*', disallow: '/' } };
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/cart', '/checkout', '/account', '/order', '/track', '/search'],
    },
    sitemap: `${site.url}/sitemap.xml`,
    host: site.url,
  };
}
