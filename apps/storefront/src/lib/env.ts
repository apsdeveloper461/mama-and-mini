import { z } from 'zod';

/** Public values are inlined at build time by Next.js, so they must be read as literal process.env keys. */
const publicSchema = z.object({
  NEXT_PUBLIC_SITE_URL: z.url().default('http://localhost:3000'),
  NEXT_PUBLIC_WHATSAPP_NUMBER: z
    .string()
    .regex(/^92\d{10}$/, 'Use the international format without +, e.g. 923001234567')
    .optional(),
  NEXT_PUBLIC_PREVIEW_CONTENT: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
  NEXT_PUBLIC_VERCEL_ENV: z.string().optional(),
});

export const publicEnv = publicSchema.parse({
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  NEXT_PUBLIC_WHATSAPP_NUMBER: process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || undefined,
  NEXT_PUBLIC_PREVIEW_CONTENT: process.env.NEXT_PUBLIC_PREVIEW_CONTENT,
  NEXT_PUBLIC_VERCEL_ENV: process.env.NEXT_PUBLIC_VERCEL_ENV,
});

/** Sample content for design review; never on production deployments. */
export const previewContent =
  publicEnv.NEXT_PUBLIC_PREVIEW_CONTENT && publicEnv.NEXT_PUBLIC_VERCEL_ENV !== 'production';
