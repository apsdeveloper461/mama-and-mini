import 'server-only';
import { z } from 'zod';

const serverSchema = z.object({
  API_URL: z.url().default('http://localhost:4000'),
  BFF_KEY_STOREFRONT: z
    .string()
    .min(32, 'BFF_KEY_STOREFRONT must match the API and be ≥32 characters'),
  /** Shared with the API, which signs its cache-refresh requests with it. */
  REVALIDATE_SECRET: z.string().min(32).optional(),
});

let cached: z.infer<typeof serverSchema> | undefined;

/** Validated lazily so `next build` of static pages doesn't need runtime secrets. */
export function serverEnv(): z.infer<typeof serverSchema> {
  cached ??= serverSchema.parse({
    API_URL: process.env.API_URL,
    BFF_KEY_STOREFRONT: process.env.BFF_KEY_STOREFRONT,
    REVALIDATE_SECRET: process.env.REVALIDATE_SECRET || undefined,
  });
  return cached;
}
