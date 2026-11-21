import { z } from 'zod';

const secret = (name: string) =>
  z
    .string()
    .min(32, `${name} must be at least 32 characters (generate with: openssl rand -hex 32)`);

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
  }));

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
