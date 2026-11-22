import { NextResponse } from 'next/server';
import { ApiError, adminApiRaw } from '@/lib/api';

type Context = { params: Promise<{ id: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The rows with problems as a CSV download, to fix in a spreadsheet and upload again. */
export async function GET(request: Request, { params }: Context) {
  const { id } = await params;
  if (!UUID.test(id)) return new NextResponse('Not found', { status: 404 });
  try {
    const upstream = await adminApiRaw(`/v1/admin/imports/${id}/errors`);
    return new NextResponse(upstream.body, {
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="import-problems-${id.slice(0, 8)}.csv"`,
        'cache-control': 'no-store',
      },
    });
  } catch (error) {
    if (error instanceof ApiError && error.problem.status === 401) {
      return NextResponse.redirect(new URL('/session-ended', request.url));
    }
    if (error instanceof ApiError) {
      return new NextResponse(error.problem.detail ?? error.problem.title, {
        status: error.problem.status,
      });
    }
    throw error;
  }
}
