import 'server-only';
import { ApiError, storeApi } from '@/lib/api/server';
import { accountErrorMessage } from '../messages';

/** What account and review actions return to forms: data, field errors, or a plain message. */
export type Result<T> =
  | { ok: true; data: T }
  | { ok: false; error?: string; fieldErrors?: Record<string, string>; signedOut?: boolean };

export function issues(list: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }>) {
  const fieldErrors: Record<string, string> = {};
  for (const issue of list) fieldErrors[issue.path.map(String).join('.')] ??= issue.message;
  return { ok: false as const, fieldErrors };
}

export async function call<T>(path: string, method: string, body?: unknown): Promise<Result<T>> {
  try {
    return { ok: true, data: await storeApi<T>(path, { method, body }) };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    if (error.problem.status === 401) {
      return { ok: false, signedOut: true, error: 'Your session ended. Sign in again.' };
    }
    const fieldErrors: Record<string, string> = {};
    for (const item of error.problem.errors ?? []) fieldErrors[item.path] ??= item.message;
    return Object.keys(fieldErrors).length > 0 && error.problem.code === 'VALIDATION_FAILED'
      ? { ok: false, fieldErrors }
      : { ok: false, error: accountErrorMessage(error.problem) };
  }
}
