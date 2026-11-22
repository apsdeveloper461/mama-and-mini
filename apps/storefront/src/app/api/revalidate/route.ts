import { revalidateTag } from 'next/cache';
import { MAX_BODY_BYTES, checkRefresh } from '@/lib/revalidation';
import { serverEnv } from '@/lib/server-env';

export const dynamic = 'force-dynamic';

const json = (status: number, body: unknown) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

/**
 * The API calls this after staff change the catalog or site content (docs/PLAN.md §7.1), so cached
 * pages update right away instead of on their timer. Server-to-server only: signed with the shared
 * secret and a timestamp, so a browser or a replayed request can't flush the cache.
 */
export async function POST(request: Request) {
  const secret = serverEnv().REVALIDATE_SECRET;
  if (!secret) return json(404, { error: 'Not found' });

  const length = Number(request.headers.get('content-length') ?? 0);
  if (length > MAX_BODY_BYTES) return json(413, { error: 'Too large' });
  const body = await request.text();
  if (body.length > MAX_BODY_BYTES) return json(413, { error: 'Too large' });

  const check = checkRefresh(secret, {
    timestamp: request.headers.get('x-mm-timestamp'),
    signature: request.headers.get('x-mm-signature'),
    body,
  });
  if (!check.ok) return json(check.status, { error: 'Refused' });

  // Expire now: the next visitor gets fresh content rather than one more stale page.
  for (const tag of check.tags) revalidateTag(tag, { expire: 0 });
  return json(200, { revalidated: check.tags.length });
}
