import { resolveColor } from '@mm/design-tokens';
import { SkipLink, Toaster } from '@mm/ui';
import type { Metadata, Viewport } from 'next';
import { Fredoka, Playfair_Display, Poppins } from 'next/font/google';
import type { ReactNode } from 'react';
import { SiteFooter } from '@/components/layout/site-footer';
import { SiteHeader } from '@/components/layout/site-header';
import { TrustBar } from '@/components/layout/trust-bar';
import { WhatsAppFab } from '@/components/layout/whatsapp-fab';
import { previewContent } from '@/lib/env';
import { NAV_CATEGORIES, site, whatsappHref } from '@/lib/site';
import { enabledTrustClaims } from '@/lib/trust';
import './globals.css';

const playfair = Playfair_Display({
  subsets: ['latin'],
  variable: '--font-playfair',
  display: 'swap',
});
const fredoka = Fredoka({ subsets: ['latin'], variable: '--font-fredoka', display: 'swap' });
const poppins = Poppins({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-poppins',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: { default: `${site.name} — ${site.tagline}`, template: `%s | ${site.name}` },
  description: site.description,
  applicationName: site.name,
  openGraph: { type: 'website', siteName: site.name, locale: 'en_PK' },
  robots: previewContent ? { index: false, follow: false } : undefined,
};

export const viewport: Viewport = {
  themeColor: resolveColor('canvas'),
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  const whatsapp = whatsappHref('Assalam-o-Alaikum! I have a question about Mama & Mini.');
  return (
    <html
      lang="en-PK"
      className={`${playfair.variable} ${fredoka.variable} ${poppins.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/* Opts into scroll reveals before first paint; content stays visible without JS. */}
        <script
          dangerouslySetInnerHTML={{ __html: "document.documentElement.classList.add('js')" }}
        />
      </head>
      <body className="flex min-h-dvh flex-col">
        <SkipLink />
        <SiteHeader categories={NAV_CATEGORIES} whatsappHref={whatsapp} />
        <TrustBar
          claims={enabledTrustClaims().map(({ key, title, href }) => ({ key, title, href }))}
        />
        <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">
          {children}
        </main>
        <SiteFooter whatsappHref={whatsapp} />
        {whatsapp ? <WhatsAppFab href={whatsapp} /> : null}
        <Toaster />
      </body>
    </html>
  );
}
