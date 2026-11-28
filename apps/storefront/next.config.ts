import type { NextConfig } from 'next';

const isDev = process.env.NODE_ENV !== 'production';
const apiOrigin = process.env.API_URL ? new URL(process.env.API_URL).origin : '';
/**
 * Where photos live when it isn't *.supabase.co or the API: S3-compatible storage (e.g. a Neon
 * branch's storage address) or a CDN. Shoppers' review photos are uploaded there from the browser.
 */
const mediaOrigin = process.env.MEDIA_ORIGIN ? new URL(process.env.MEDIA_ORIGIN).origin : '';
/** Product photos: Supabase Storage, the API itself when it serves local files, or MEDIA_ORIGIN. */
const mediaOrigins = ['https://*.supabase.co', apiOrigin, mediaOrigin].filter(Boolean);

/**
 * Storefront CSP (docs/PLAN.md §10.6). Cached catalog pages can't use per-request nonces (they force
 * dynamic rendering), so scripts are limited to self + Turnstile with inline allowed for Next's
 * bootstrap. Tokens are httpOnly and never readable by scripts, which bounds the impact of XSS.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com${isDev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${[...new Set(mediaOrigins)].join(' ')}`,
  "font-src 'self'",
  `connect-src 'self' ${apiOrigin} ${mediaOrigin} https://*.supabase.co https://challenges.cloudflare.com${isDev ? ' ws:' : ''}`.trim(),
  'frame-src https://challenges.cloudflare.com',
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  ...(isDev ? [] : ['upgrade-insecure-requests']),
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: csp },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
];

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: '*.supabase.co', pathname: '/storage/v1/object/public/**' },
    ],
  },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default config;
