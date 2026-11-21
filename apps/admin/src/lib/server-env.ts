import { z } from 'zod';

const schema = z.object({
  API_URL: z.url().default('http://localhost:4000'),
  BFF_KEY_ADMIN: z.string().min(32, 'BFF_KEY_ADMIN must match the API and be ≥32 characters'),
});

let cached: z.infer<typeof schema> | undefined;

/** Server-only configuration, validated on first use (also used by the proxy). */
export function serverEnv(): z.infer<typeof schema> {
  cached ??= schema.parse({
    API_URL: process.env.API_URL,
    BFF_KEY_ADMIN: process.env.BFF_KEY_ADMIN,
  });
  return cached;
}
