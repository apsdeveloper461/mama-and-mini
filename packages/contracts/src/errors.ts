/**
 * Stable machine-readable error codes returned in problem-details responses (RFC 9457).
 * UIs map codes to friendly copy; they never parse `detail` strings.
 */
export const ERROR_CODES = [
  // Generic
  'VALIDATION_FAILED',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'STALE_VERSION',
  'RATE_LIMITED',
  'PAYLOAD_TOO_LARGE',
  'SERVICE_UNAVAILABLE',
  'INTERNAL',
  // Auth
  'INVALID_CREDENTIALS',
  'ACCOUNT_LOCKED',
  'ACCOUNT_DISABLED',
  'EMAIL_NOT_VERIFIED',
  'OTP_INVALID',
  'OTP_EXPIRED',
  'OTP_ATTEMPTS_EXCEEDED',
  'OTP_RESEND_TOO_SOON',
  'OTP_DELIVERY_FAILED',
  'SESSION_EXPIRED',
  'TOKEN_INVALID',
  // Commerce
  'OUT_OF_STOCK',
  'PRICE_CHANGED',
  'CART_EMPTY',
  'COD_LIMIT_EXCEEDED',
  'COD_BLOCKED',
  'TOO_MANY_OPEN_ORDERS',
  'SHIPPING_UNAVAILABLE',
  'COUNTRY_NOT_ENABLED',
  'INVALID_STATUS_TRANSITION',
  'PROMO_NOT_FOUND',
  'PROMO_NOT_STARTED',
  'PROMO_EXPIRED',
  'PROMO_MIN_SUBTOTAL',
  'PROMO_USAGE_LIMIT',
  'PROMO_ALREADY_USED',
  'PROMO_NOT_ELIGIBLE',
  'BOT_CHECK_FAILED',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === 'string' && (ERROR_CODES as readonly string[]).includes(value);
}
