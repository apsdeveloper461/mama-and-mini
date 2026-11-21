import { ApiError } from '@mm/bff';

/** What a form-backing server action returns to its client component. */
export type ActionResult<T = undefined> =
  { ok: true; data: T } | { ok: false; error?: string; fieldErrors?: Record<string, string> };

/** Turns an API problem into a form message plus per-field errors (keyed by API paths). */
export function failure(error: unknown): {
  ok: false;
  error?: string;
  fieldErrors?: Record<string, string>;
} {
  if (!(error instanceof ApiError)) throw error;
  const fieldErrors: Record<string, string> = {};
  for (const item of error.problem.errors ?? []) fieldErrors[item.path] ??= item.message;
  const hasFields = Object.keys(fieldErrors).length > 0;
  return {
    ok: false,
    ...(hasFields ? { fieldErrors } : {}),
    error:
      hasFields && error.problem.code === 'VALIDATION_FAILED'
        ? undefined
        : (error.problem.detail ?? error.problem.title),
  };
}

/** Zod issues (from client-side contract validation) in the same shape as API field errors. */
export function issuesToFieldErrors(
  issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }>,
): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of issues) fieldErrors[issue.path.map(String).join('.')] ??= issue.message;
  return fieldErrors;
}
