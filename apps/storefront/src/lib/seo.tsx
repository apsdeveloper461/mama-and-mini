import { site } from './site';

const LT = '<';
const ESCAPED_LT = `${String.fromCharCode(92)}u003c`;

/**
 * Structured data for search engines. Names come from staff, so "<" is escaped to keep the script
 * element closed only where we close it.
 */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  const json = JSON.stringify(data).split(LT).join(ESCAPED_LT);
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}

/** schema.org BreadcrumbList for a trail of [name, path] steps, Home first. */
export function breadcrumbData(steps: Array<{ name: string; path: string }>) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: steps.map((step, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: step.name,
      item: new URL(step.path, site.url).toString(),
    })),
  };
}
