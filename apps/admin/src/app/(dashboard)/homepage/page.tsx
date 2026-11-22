import type { AnnouncementSetting } from '@mm/contracts';
import { redirect } from 'next/navigation';
import { AnnouncementForm } from '@/features/content/components/announcement-form';
import { adminApiOrSignIn } from '@/lib/api';
import { can, getMe } from '@/lib/me';

export const metadata = { title: 'Homepage' };

export default async function HomepagePage() {
  const me = await getMe();
  if (!can(me, 'content:write')) redirect('/');
  const announcement = await adminApiOrSignIn<Required<AnnouncementSetting>>(
    '/v1/admin/content/announcement',
  );

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <div>
        <h1 className="text-h1 font-semibold text-ink">Homepage</h1>
        <p className="mt-1 text-small text-ink-muted">
          Product rows fill themselves: Bestsellers from products marked Popular, Under Rs 999 from
          prices and stock, New Arrivals from the last 30 days of publishing.
        </p>
      </div>
      <AnnouncementForm initial={announcement} />
    </div>
  );
}
