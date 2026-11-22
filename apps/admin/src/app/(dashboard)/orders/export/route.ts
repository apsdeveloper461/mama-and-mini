import { NextResponse } from 'next/server';
import { ApiError, adminApiRaw } from '@/lib/api';

const PASSED = ['view', 'status', 'q'] as const;

/** Streams the API's order CSV (same filters as the list) to the browser as a download. */
export async function GET(request: Request) {
  const incoming = new URL(request.url).searchParams;
  const query = new URLSearchParams();
  for (const key of PASSED) {
    const value = incoming.get(key);
    if (value) query.set(key, value);
  }
  try {
    const upstream = await adminApiRaw(`/v1/admin/orders/export?${query.toString()}`);
    const date = new Date().toISOString().slice(0, 10);
    return new NextResponse(upstream.body, {
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="mama-and-mini-orders-${date}.csv"`,
        'cache-control': 'no-store',
      },
    });
  } catch (error) {
    if (error instanceof ApiError && error.problem.status === 401) {
      return NextResponse.redirect(new URL('/session-ended', request.url));
    }
    if (error instanceof ApiError && error.problem.status === 403) {
      return new NextResponse('You do not have access to export orders.', { status: 403 });
    }
    throw error;
  }
}
