import { NextResponse } from 'next/server';
import { ApiError, adminApiRaw } from '@/lib/api';

const ID = /^[0-9a-f-]{36}$/i;

/**
 * A review photo for the moderation screen. Photos waiting for approval are private, so the browser
 * can't load them from storage; this passes the API's copy through with the admin's session.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string; photoId: string }> },
) {
  const { id, photoId } = await params;
  if (!ID.test(id) || !ID.test(photoId)) return new NextResponse('Not found', { status: 404 });
  try {
    const upstream = await adminApiRaw(`/v1/admin/reviews/${id}/photos/${photoId}`);
    return new NextResponse(upstream.body, {
      headers: {
        'content-type': 'image/webp',
        'cache-control': 'private, no-store',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch (error) {
    if (error instanceof ApiError && error.problem.status === 401) {
      return NextResponse.redirect(new URL('/session-ended', request.url));
    }
    if (error instanceof ApiError && [403, 404].includes(error.problem.status)) {
      return new NextResponse('Not found', { status: 404 });
    }
    throw error;
  }
}
