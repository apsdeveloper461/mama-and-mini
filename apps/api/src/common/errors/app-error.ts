import { ErrorCode, FieldError } from '@mm/contracts';

const DEFAULT_STATUS: Partial<Record<ErrorCode, number>> = {
  VALIDATION_FAILED: 400,
  UNAUTHENTICATED: 401,
  INVALID_CREDENTIALS: 401,
  SESSION_EXPIRED: 401,
  TOKEN_INVALID: 401,
  OTP_INVALID: 401,
  OTP_EXPIRED: 401,
  FORBIDDEN: 403,
  ACCOUNT_DISABLED: 403,
  EMAIL_NOT_VERIFIED: 403,
  COD_BLOCKED: 403,
  BOT_CHECK_FAILED: 403,
  NOT_FOUND: 404,
  PROMO_NOT_FOUND: 404,
  CONFLICT: 409,
  STALE_VERSION: 409,
  OUT_OF_STOCK: 409,
  PRICE_CHANGED: 409,
  INVALID_STATUS_TRANSITION: 409,
  PAYLOAD_TOO_LARGE: 413,
  ACCOUNT_LOCKED: 423,
  RATE_LIMITED: 429,
  OTP_RESEND_TOO_SOON: 429,
  OTP_ATTEMPTS_EXCEEDED: 429,
  INTERNAL: 500,
  SERVICE_UNAVAILABLE: 503,
  OTP_DELIVERY_FAILED: 503,
};

const DEFAULT_TITLE: Partial<Record<ErrorCode, string>> = {
  VALIDATION_FAILED: 'Some details need fixing',
  UNAUTHENTICATED: 'Please sign in',
  FORBIDDEN: "You don't have access to this",
  NOT_FOUND: "We couldn't find that",
  CONFLICT: 'This conflicts with the current state',
  STALE_VERSION: 'This was changed by someone else',
  RATE_LIMITED: 'Too many attempts',
  INTERNAL: 'Something went wrong',
  SERVICE_UNAVAILABLE: 'Temporarily unavailable',
};

/** The only error type business code throws. The problem-details filter turns it into RFC 9457 JSON. */
export class AppError extends Error {
  readonly status: number;
  readonly title: string;

  constructor(
    readonly code: ErrorCode,
    readonly detail?: string,
    options: {
      status?: number;
      title?: string;
      errors?: FieldError[];
      headers?: Record<string, string>;
    } = {},
  ) {
    super(detail ?? code);
    this.name = 'AppError';
    this.status = options.status ?? DEFAULT_STATUS[code] ?? 422;
    this.title = options.title ?? DEFAULT_TITLE[code] ?? code.replace(/_/g, ' ').toLowerCase();
    this.errors = options.errors;
    this.headers = options.headers;
  }

  readonly errors: FieldError[] | undefined;
  readonly headers: Record<string, string> | undefined;

  static unauthenticated(detail = 'Sign in to continue.'): AppError {
    return new AppError('UNAUTHENTICATED', detail);
  }

  static forbidden(detail = "You don't have permission to do this."): AppError {
    return new AppError('FORBIDDEN', detail);
  }

  static notFound(detail = "We couldn't find what you were looking for."): AppError {
    return new AppError('NOT_FOUND', detail);
  }

  static rateLimited(retryAfterSeconds: number): AppError {
    return new AppError('RATE_LIMITED', `Please wait ${retryAfterSeconds}s and try again.`, {
      headers: { 'Retry-After': String(retryAfterSeconds) },
    });
  }
}
