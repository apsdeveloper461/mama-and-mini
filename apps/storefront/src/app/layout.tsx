import { resolveColor } from '@mm/design-tokens';
import { SkipLink, Toaster } from '@mm/ui';
import type { Metadata, Viewport } from 'next';
import {
  Baloo_2,
  Bricolage_Grotesque,
  Cormorant_Garamond,
  DM_Sans,
  DM_Serif_Display,
  Fraunces,
  Fredoka,
  Manrope,
  Noto_Nastaliq_Urdu,
  Nunito_Sans,
  Playfair_Display,
  Plus_Jakarta_Sans,
  Poppins,
} from 'next/font/google';
import type { ReactNode } from 'react';
import { AnnouncementBar } from '@/components/layout/announcement-bar';
import { CartProvider } from '@/features/cart/components/cart-provider';
import { SiteFooter } from '@/components/layout/site-footer';
import { SiteHeader } from '@/components/layout/site-header';
import { TrustBar } from '@/components/layout/trust-bar';
import { WhatsAppFab } from '@/components/layout/whatsapp-fab';
import { RouteMotion } from '@/components/route-motion';
import { ThemePreview } from '@/features/theme-preview/theme-preview';
import { previewContent } from '@/lib/env';
import { site, whatsappHref } from '@/lib/site';
import { getSite } from '@/lib/store-data';
import { enabledTrustClaims } from '@/lib/trust';
import './globals.css';

/** Headings: a bold, friendly grotesque. */
const bricolage = Bricolage_Grotesque({
  subsets: ['latin'],
  variable: '--font-bricolage',
  display: 'swap',
});
/** Body text, prices and controls. */
const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-jakarta',
  display: 'swap',
});
/** Urdu lines only (the hero tagline); not preloaded, so English pages don't wait for it. */
const urdu = Noto_Nastaliq_Urdu({
  subsets: ['arabic'],
  weight: '400',
  variable: '--font-urdu',
  display: 'swap',
  preload: false,
});
/**
 * Fonts for the theme preview panel (design review only). Not preloaded and only attached on preview
 * deployments, so the live shop never downloads them.
 */
const playfair = Playfair_Display({
  subsets: ['latin'],
  display: 'swap',
  preload: false,
  variable: '--font-playfair',
});
const fredoka = Fredoka({
  subsets: ['latin'],
  display: 'swap',
  preload: false,
  variable: '--font-fredoka',
});
const poppins = Poppins({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  display: 'swap',
  preload: false,
  variable: '--font-poppins',
});
const fraunces = Fraunces({
  subsets: ['latin'],
  display: 'swap',
  preload: false,
  variable: '--font-fraunces',
});
const cormorant = Cormorant_Garamond({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  display: 'swap',
  preload: false,
  variable: '--font-cormorant',
});
const dmSerif = DM_Serif_Display({
  subsets: ['latin'],
  weight: '400',
  display: 'swap',
  preload: false,
  variable: '--font-dm-serif',
});
const baloo = Baloo_2({
  subsets: ['latin'],
  display: 'swap',
  preload: false,
  variable: '--font-baloo',
});
const dmSans = DM_Sans({
  subsets: ['latin'],
  display: 'swap',
  preload: false,
  variable: '--font-dm-sans',
});
const nunitoSans = Nunito_Sans({
  subsets: ['latin'],
  display: 'swap',
  preload: false,
  variable: '--font-nunito-sans',
});
const manrope = Manrope({
  subsets: ['latin'],
  display: 'swap',
  preload: false,
  variable: '--font-manrope',
});
const previewFonts = [
  playfair,
  fredoka,
  poppins,
  fraunces,
  cormorant,
  dmSerif,
  baloo,
  dmSans,
  nunitoSans,
  manrope,
]
  .map((font) => font.variable)
  .join(' ');

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: { default: `${site.name} — ${site.tagline}`, template: `%s | ${site.name}` },
  description: site.description,
  applicationName: site.name,
  openGraph: { type: 'website', siteName: site.name, locale: 'en_PK' },
  robots: previewContent ? { index: false, follow: false } : undefined,
};

/** Cached pages also refresh on this timer, in case a refresh request from the API is missed. */
export const revalidate = 300;

export const viewport: Viewport = {
  themeColor: resolveColor('canvas'),
  width: 'device-width',
  initialScale: 1,
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const { categories, announcement, trustClaims } = await getSite();
  const whatsapp = whatsappHref('Assalam-o-Alaikum! I have a question about Mama & Mini.');
  return (
    <html
      lang="en-PK"
      className={`${bricolage.variable} ${jakarta.variable} ${urdu.variable}${previewContent ? ` ${previewFonts}` : ''}`}
      suppressHydrationWarning
    >
      <head>
        {/* Opts into scroll reveals before first paint; content stays visible without JS. */}
        <script
          dangerouslySetInnerHTML={{ __html: "document.documentElement.classList.add('js')" }}
        />
      </head>
      <body className="flex min-h-dvh flex-col">
        <CartProvider>
          <SkipLink />
          {announcement ? (
            <AnnouncementBar text={announcement.text} href={announcement.href} />
          ) : null}
          <SiteHeader categories={categories} whatsappHref={whatsapp} />
          <TrustBar
            claims={enabledTrustClaims(trustClaims).map(({ key, title, href }) => ({
              key,
              title,
              href,
            }))}
          />
          <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">
            <RouteMotion>{children}</RouteMotion>
          </main>
          <SiteFooter whatsappHref={whatsapp} />
          {whatsapp ? <WhatsAppFab href={whatsapp} /> : null}
          {previewContent ? <ThemePreview /> : null}
          <Toaster />
        </CartProvider>
      </body>
    </html>
  );
}
