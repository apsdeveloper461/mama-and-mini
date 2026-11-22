import { z } from 'zod';
import { normalizePhonePK } from '@mm/utils';
import { ADMIN_ROLES, PERMISSIONS } from './permissions';

export const ADMIN_PASSWORD_MIN = 12;
export const PASSWORD_MAX = 128;
export const OTP_LENGTH = 6;

/** Trimmed, lower-cased email; used for every email field the API accepts. */
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email('Enter a valid email address'));

export const adminPasswordSchema = z
  .string()
  .min(ADMIN_PASSWORD_MIN, `Use at least ${ADMIN_PASSWORD_MIN} characters`)
  .max(PASSWORD_MAX, `Use at most ${PASSWORD_MAX} characters`);

const opaqueToken = z.string().min(20).max(200);

export const sessionTokensSchema = z.object({
  accessToken: z.string(),
  accessTokenExpiresAt: z.iso.datetime(),
  refreshToken: z.string(),
  refreshTokenExpiresAt: z.iso.datetime(),
});
export type SessionTokens = z.infer<typeof sessionTokensSchema>;

export const adminLoginRequestSchema = z
  .object({
    email: emailSchema,
    password: z.string().min(1, 'Enter your password').max(PASSWORD_MAX),
  })
  .strict();
export type AdminLoginRequest = z.infer<typeof adminLoginRequestSchema>;

/** Step 1 result: signed in directly (verification off) or a code was emailed (verification on). */
export const adminLoginResponseSchema = z.discriminatedUnion('step', [
  z.object({ step: z.literal('session'), tokens: sessionTokensSchema }),
  z.object({
    step: z.literal('verify'),
    challengeId: z.uuid(),
    /** Returned once; the admin app keeps it in an httpOnly cookie to bind the code to this browser. */
    bindingToken: z.string(),
    maskedEmail: z.string(),
    expiresAt: z.iso.datetime(),
    resendAvailableAt: z.iso.datetime(),
  }),
]);
export type AdminLoginResponse = z.infer<typeof adminLoginResponseSchema>;

export const adminVerifyRequestSchema = z
  .object({
    challengeId: z.uuid(),
    bindingToken: opaqueToken,
    code: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'Enter the 6-digit code'),
  })
  .strict();
export type AdminVerifyRequest = z.infer<typeof adminVerifyRequestSchema>;

export const adminResendRequestSchema = z
  .object({ challengeId: z.uuid(), bindingToken: opaqueToken })
  .strict();
export type AdminResendRequest = z.infer<typeof adminResendRequestSchema>;

export const adminResendResponseSchema = z.object({
  expiresAt: z.iso.datetime(),
  resendAvailableAt: z.iso.datetime(),
  resendsRemaining: z.number().int(),
});

export const refreshRequestSchema = z.object({ refreshToken: opaqueToken }).strict();
export type RefreshRequest = z.infer<typeof refreshRequestSchema>;

/** Refresh may return no new refresh token inside the rotation grace window (parallel requests). */
export const refreshResponseSchema = z.object({
  accessToken: z.string(),
  accessTokenExpiresAt: z.iso.datetime(),
  refreshToken: z.string().nullable(),
  refreshTokenExpiresAt: z.iso.datetime().nullable(),
});
export type RefreshResponse = z.infer<typeof refreshResponseSchema>;

export const acceptInviteRequestSchema = z
  .object({ token: opaqueToken, password: adminPasswordSchema })
  .strict();
export type AcceptInviteRequest = z.infer<typeof acceptInviteRequestSchema>;

export const adminMeSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  name: z.string(),
  role: z.enum(ADMIN_ROLES),
  permissions: z.array(z.enum(PERMISSIONS)),
  /** False when ADMIN_LOGIN_EMAIL_OTP is disabled — the admin UI warns owners. */
  emailVerificationOnLogin: z.boolean(),
});
export type AdminMe = z.infer<typeof adminMeSchema>;

// ── Customers (docs/PLAN.md §10.1) ─────────────────────────────────────────

export const CUSTOMER_PASSWORD_MIN = 8;

export const customerPasswordSchema = z
  .string()
  .min(CUSTOMER_PASSWORD_MIN, `Use at least ${CUSTOMER_PASSWORD_MIN} characters`)
  .max(PASSWORD_MAX, `Use at most ${PASSWORD_MAX} characters`);

export const personNameSchema = z
  .string()
  .trim()
  .min(2, 'Enter your full name')
  .max(80, 'Use at most 80 characters');

/** Any common way of typing a Pakistani mobile number; parses to E.164 (+923XXXXXXXXX). */
export const pkMobileSchema = z
  .string()
  .trim()
  .max(20, 'Enter a mobile number like 0300 1234567')
  .transform((value, ctx) => {
    const normalised = normalizePhonePK(value);
    if (!normalised) {
      ctx.addIssue({ code: 'custom', message: 'Enter a mobile number like 0300 1234567' });
      return z.NEVER;
    }
    return normalised;
  });

export const customerRegisterRequestSchema = z
  .object({
    name: personNameSchema,
    email: emailSchema,
    phone: pkMobileSchema,
    password: customerPasswordSchema,
    marketingOptIn: z.boolean().default(false),
  })
  .strict();
export type CustomerRegisterRequest = z.input<typeof customerRegisterRequestSchema>;

export const customerLoginRequestSchema = z
  .object({
    email: emailSchema,
    password: z.string().min(1, 'Enter your password').max(PASSWORD_MAX),
  })
  .strict();
export type CustomerLoginRequest = z.infer<typeof customerLoginRequestSchema>;

export const customerMeSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.string(),
  emailVerified: z.boolean(),
  /** E.164; null for accounts created before a phone was required. */
  phone: z.string().nullable(),
});
export type CustomerMe = z.infer<typeof customerMeSchema>;

/** Register, sign-in and reset all end signed in. */
export const customerSessionResponseSchema = z.object({
  tokens: sessionTokensSchema,
  customer: customerMeSchema,
});
export type CustomerSessionResponse = z.infer<typeof customerSessionResponseSchema>;

export const verifyEmailRequestSchema = z.object({ token: opaqueToken }).strict();
export type VerifyEmailRequest = z.infer<typeof verifyEmailRequestSchema>;

export const forgotPasswordRequestSchema = z.object({ email: emailSchema }).strict();
export type ForgotPasswordRequest = z.infer<typeof forgotPasswordRequestSchema>;

export const resetPasswordRequestSchema = z
  .object({ token: opaqueToken, password: customerPasswordSchema })
  .strict();
export type ResetPasswordRequest = z.infer<typeof resetPasswordRequestSchema>;
