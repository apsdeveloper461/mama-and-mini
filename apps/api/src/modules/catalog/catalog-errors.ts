import { AppError } from '../../common/errors/app-error';

/** A single-field problem the admin form can show next to the field. */
export function fieldProblem(
  code: 'VALIDATION_FAILED' | 'CONFLICT',
  path: string,
  message: string,
  fieldCode = code === 'CONFLICT' ? 'taken' : 'invalid',
): AppError {
  return new AppError(code, message, { errors: [{ path, code: fieldCode, message }] });
}

/** The Postgres unique constraint a failed write ran into, if any (Drizzle wraps driver errors). */
export function uniqueViolation(error: unknown): string | null {
  const cause = (error as { cause?: { code?: string; constraint_name?: string } } | null)?.cause;
  return cause?.code === '23505' ? (cause.constraint_name ?? 'unique') : null;
}
