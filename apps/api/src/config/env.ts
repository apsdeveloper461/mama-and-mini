import { z } from 'zod';

const secret = (name: string) =>
  z
    .string()
    .min(32, `${name} must be at least 32 characters (generate with: openssl rand -hex 32)`);

/** PEM keys may arrive with literal \n sequences from env dashboards. */
const pem = (name: string) =>
  z
    .string()
    .transform((value) => value.replace(/\\n/g, '\n').trim())
    .refine(
      (value) => value.includes('-----BEGIN '),
      `${name} must be a PEM key (pnpm --filter @mm/api keys:generate)`,
    );

const booleanString = z
  .enum(['true', 'false'])
  .transform((value) => value === 'true')
  .optional();

/**
 * Every environment variable the API reads. The app refuses to boot when this fails, so a missing
 * or malformed secret is caught at deploy time rather than at the first customer request.
 */
export const envSchema = z
  .object({
    APP_ENV: z.enum(['local', 'test', 'staging', 'production']).default('local'),
    PORT: z.coerce.number().int().default(4000),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
    STOREFRONT_ORIGIN: z.url().default('http://localhost:3000'),
    ADMIN_ORIGIN: z.url().default('http://localhost:3001'),
    BFF_KEY_STOREFRONT: secret('BFF_KEY_STOREFRONT'),
    BFF_KEY_ADMIN: secret('BFF_KEY_ADMIN'),
    JOBS_TICK_SECRET: secret('JOBS_TICK_SECRET'),
    /** App role connection through the Supabase transaction pooler (port 6543). */
    DATABASE_URL: z.url(),
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(20).default(5),
    JWT_ISSUER: z.string().min(3).default('mama-and-mini-api'),
    JWT_ADMIN_PRIVATE_KEY: pem('JWT_ADMIN_PRIVATE_KEY'),
    JWT_ADMIN_PUBLIC_KEY: pem('JWT_ADMIN_PUBLIC_KEY'),
    JWT_ADMIN_KID: z.string().min(1).default('admin-1'),
    JWT_CUSTOMER_PRIVATE_KEY: pem('JWT_CUSTOMER_PRIVATE_KEY'),
    JWT_CUSTOMER_PUBLIC_KEY: pem('JWT_CUSTOMER_PUBLIC_KEY'),
    JWT_CUSTOMER_KID: z.string().min(1).default('customer-1'),
    /** Per-login email verification for admins (docs/PLAN.md §10.2). */
    ADMIN_LOGIN_EMAIL_OTP: z.enum(['enabled', 'disabled']).default('enabled'),
    OTP_HMAC_SECRET: secret('OTP_HMAC_SECRET'),
    ADMIN_APP_URL: z.url().default('http://localhost:3001'),
    STOREFRONT_APP_URL: z.url().default('http://localhost:3000'),
    /** The storefront's cache refresh endpoint; when unset, pages refresh on their own timer. */
    STOREFRONT_REVALIDATE_URL: z.url().optional(),
    REVALIDATE_SECRET: z.string().min(32).optional(),
    /** Where product images live: Supabase or any S3-compatible storage when deployed, the local disk in development. */
    STORAGE_DRIVER: z.enum(['supabase', 's3', 'local']).optional(),
    SUPABASE_URL: z.url().optional(),
    SUPABASE_SERVICE_ROLE_KEY: z.string().min(20).optional(),
    /** S3-compatible storage (Neon Object Storage, Cloudflare R2, AWS S3): the endpoint, e.g. a Neon branch's storage address. */
    S3_ENDPOINT: z.url().optional(),
    S3_REGION: z.string().min(1).default('us-east-1'),
    S3_ACCESS_KEY_ID: z.string().min(1).optional(),
    S3_SECRET_ACCESS_KEY: z.string().min(1).optional(),
    /** Path-style addresses (endpoint/bucket/key); Neon needs them. */
    S3_FORCE_PATH_STYLE: z
      .enum(['true', 'false'])
      .default('true')
      .transform((value) => value === 'true'),
    /** Added before the media, media-originals and imports bucket names (for AWS, where names are global). */
    S3_BUCKET_PREFIX: z
      .string()
      .regex(/^[a-z0-9.-]*$/, 'Use lowercase letters, numbers, dots and dashes')
      .default(''),
    /** Optional CDN in front of the public media bucket (no trailing slash). */
    MEDIA_PUBLIC_BASE_URL: z.url().optional(),
    /** Local driver only: this API's address as the browser reaches it, and where files are kept. */
    API_PUBLIC_URL: z.url().default('http://localhost:4000'),
    LOCAL_STORAGE_DIR: z.string().min(1).default('.local-storage'),
    RESEND_API_KEY: z.string().min(1).optional(),
    EMAIL_FROM_SECURITY: z.string().default('Mama & Mini Security <security@mamaandmini.pk>'),
    EMAIL_FROM_ORDERS: z.string().default('Mama & Mini <orders@mamaandmini.pk>'),
    EMAIL_REPLY_TO: z.email().optional(),
    UPSTASH_REDIS_REST_URL: z.url().optional(),
    UPSTASH_REDIS_REST_TOKEN: z.string().min(1).optional(),
    SWAGGER_ENABLED: booleanString,
  })
  .superRefine((env, ctx) => {
    const deployed = env.APP_ENV === 'staging' || env.APP_ENV === 'production';
    if (deployed && (!env.UPSTASH_REDIS_REST_URL || !env.UPSTASH_REDIS_REST_TOKEN)) {
      ctx.addIssue({
        code: 'custom',
        path: ['UPSTASH_REDIS_REST_URL'],
        message:
          'Upstash Redis is required in staging and production (rate limits must be shared).',
      });
    }
    // Staging may run without Resend: emails then go to the function log (email.module.ts).
    if (env.APP_ENV === 'production' && !env.RESEND_API_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['RESEND_API_KEY'],
        message: 'Resend is required in production (login codes and order emails).',
      });
    }
    const driver = defaultDriver(env);
    if (deployed && driver === 'local') {
      ctx.addIssue({
        code: 'custom',
        path: ['STORAGE_DRIVER'],
        message:
          'Staging and production store images in Supabase or S3-compatible storage, not on disk.',
      });
    }
    if (driver === 'supabase' && (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY)) {
      ctx.addIssue({
        code: 'custom',
        path: ['SUPABASE_URL'],
        message: 'SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are needed for Supabase Storage.',
      });
    }
    if (
      driver === 's3' &&
      (!env.S3_ENDPOINT || !env.S3_ACCESS_KEY_ID || !env.S3_SECRET_ACCESS_KEY)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['S3_ENDPOINT'],
        message:
          'S3_ENDPOINT, S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY are needed for S3 storage.',
      });
    }
    if (env.STOREFRONT_REVALIDATE_URL && !env.REVALIDATE_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['REVALIDATE_SECRET'],
        message:
          'REVALIDATE_SECRET (32+ characters, same as the storefront) is needed to refresh it.',
      });
    }
    if (env.JWT_CUSTOMER_PUBLIC_KEY === env.JWT_ADMIN_PUBLIC_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_CUSTOMER_PUBLIC_KEY'],
        message: 'Customer and admin JWT key pairs must differ.',
      });
    }
    if (env.BFF_KEY_STOREFRONT === env.BFF_KEY_ADMIN) {
      ctx.addIssue({
        code: 'custom',
        path: ['BFF_KEY_ADMIN'],
        message: 'Storefront and admin BFF keys must differ.',
      });
    }
  })
  .transform((env) => ({
    ...env,
    SWAGGER_ENABLED: env.SWAGGER_ENABLED ?? env.APP_ENV !== 'production',
    STORAGE_DRIVER: defaultDriver(env),
  }));

/** Unset: S3 when an endpoint is given, Supabase when deployed, otherwise the local disk. */
function defaultDriver(env: {
  STORAGE_DRIVER?: 'supabase' | 's3' | 'local';
  S3_ENDPOINT?: string;
  APP_ENV: string;
}): 'supabase' | 's3' | 'local' {
  if (env.STORAGE_DRIVER) return env.STORAGE_DRIVER;
  if (env.S3_ENDPOINT) return 's3';
  return env.APP_ENV === 'staging' || env.APP_ENV === 'production' ? 'supabase' : 'local';
}

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues.map(
      (issue) => `  - ${issue.path.join('.')}: ${issue.message}`,
    );
    throw new Error(`Invalid API environment:\n${problems.join('\n')}`);
  }
  return result.data;
}
