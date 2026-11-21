import type { ErrorCode, ProblemDetails } from '@mm/contracts';

/** Friendly copy for account errors, keyed by the API's stable error codes (docs/PLAN.md §5.10). */
const COPY: Partial<Record<ErrorCode, string>> = {
  INVALID_CREDENTIALS: "That email and password don't match. Check them and try again.",
  ACCOUNT_DISABLED: 'This account is turned off. Message us on WhatsApp and we will help.',
  TOKEN_INVALID: 'This link has expired or was already used. Ask for a new one below.',
  SESSION_EXPIRED: 'You were signed out. Please sign in again.',
  SERVICE_UNAVAILABLE: 'We are having a little trouble right now. Please try again shortly.',
  INTERNAL: 'Something went wrong on our side. Please try again.',
};

/** Prefers the API's specific detail when it carries timing ("try again in 12 min"). */
export function accountErrorMessage(problem: ProblemDetails): string {
  if (problem.code === 'ACCOUNT_LOCKED' || problem.code === 'RATE_LIMITED') {
    return problem.detail ?? 'Please wait a little and try again.';
  }
  return COPY[problem.code] ?? problem.detail ?? 'Something went wrong. Please try again.';
}
