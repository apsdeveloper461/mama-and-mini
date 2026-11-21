import { EmptyState } from '@mm/ui/server';
import { notFound } from 'next/navigation';
import { NAV_ITEMS } from '@/lib/navigation';

type Props = { params: Promise<{ section: string[] }> };

function itemFor(section: string[]) {
  return NAV_ITEMS.find((item) => item.href === `/${section[0] ?? ''}`);
}

export async function generateMetadata({ params }: Props) {
  const item = itemFor((await params).section);
  return { title: item?.label ?? 'Not found' };
}

/**
 * Landing state for modules that haven't shipped yet; each feature replaces its section with real
 * pages. Unknown paths are a 404.
 */
export default async function SectionPage({ params }: Props) {
  const item = itemFor((await params).section);
  if (!item) notFound();
  const Icon = item.icon;
  return (
    <div className="rounded-lg border border-line bg-surface">
      <EmptyState
        illustration={<Icon className="size-12 text-ink-subtle" strokeWidth={1.5} />}
        title={item.label}
        description={`${item.summary} This section arrives with its feature.`}
      />
    </div>
  );
}
