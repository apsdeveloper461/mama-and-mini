import { NextResponse } from 'next/server';
import { ApiError, adminApiRaw } from '@/lib/api';

/** Streams the API's inventory CSV to the browser as a download (the proxy has already checked the session). */
export async function GET(request: Request) {
  try {
    const upstream = await adminApiRaw('/v1/admin/inventory/export');
    const date = new Date().toISOString().slice(0, 10);
    return new NextResponse(upstream.body, {
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="mama-and-mini-inventory-${date}.csv"`,
        'cache-control': 'no-store',
      },
    });
  } catch (error) {
    if (error instanceof ApiError && error.problem.status === 401) {
      return NextResponse.redirect(new URL('/session-ended', request.url));
    }
    if (error instanceof ApiError && error.problem.status === 403) {
      return new NextResponse('You do not have access to inventory.', { status: 403 });
    }
    throw error;
  }
}
