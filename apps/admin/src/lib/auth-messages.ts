import type { ErrorCode, ProblemDetails } from '@mm/contracts';

/** Friendly copy for sign-in errors, keyed by the API's stable error codes. */
const COPY: Partial<Record<ErrorCode, string>> = {
  INVALID_CREDENTIALS: "That email and password don't match. Check them and try again.",
  ACCOUNT_DISABLED: 'This account is disabled. Ask the store owner for access.',
  OTP_INVALID: "That code isn't right.",
  OTP_EXPIRED: 'That code has expired. Start again to get a new one.',
  OTP_ATTEMPTS_EXCEEDED: 'Too many incorrect codes. Start again to get a new one.',
  OTP_DELIVERY_FAILED: "We couldn't send your code. Please try again in a minute.",
  OTP_RESEND_TOO_SOON: 'Please wait a moment before asking for another code.',
  TOKEN_INVALID: 'This link has expired or was already used. Ask the owner for a new invite.',
  SERVICE_UNAVAILABLE: 'The store is temporarily unavailable. Please try again shortly.',
};

/** Prefers the API's specific detail (e.g. "3 tries left", "try again in 12 min") when it has one. */
export function authErrorMessage(problem: ProblemDetails): string {
  if (
    problem.code === 'ACCOUNT_LOCKED' ||
    problem.code === 'RATE_LIMITED' ||
    problem.code === 'OTP_INVALID'
  ) {
    return problem.detail ?? COPY[problem.code] ?? 'Please try again shortly.';
  }
  return COPY[problem.code] ?? problem.detail ?? 'Something went wrong. Please try again.';
}
