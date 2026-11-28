import { resolveColor } from '@mm/design-tokens';
import { Toaster } from '@mm/ui';
import type { Metadata, Viewport } from 'next';
import { Playfair_Display, Poppins } from 'next/font/google';
import type { ReactNode } from 'react';
import { RouteMotion } from '@/components/shell/route-motion';
import './globals.css';

const playfair = Playfair_Display({
  subsets: ['latin'],
  variable: '--font-playfair',
  display: 'swap',
});
const poppins = Poppins({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-poppins',
  display: 'swap',
});

export const metadata: Metadata = {
  title: { default: 'Mama & Mini Admin', template: '%s · Mama & Mini Admin' },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: resolveColor('surface-muted'),
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${playfair.variable} ${poppins.variable}`}>
      <body className="min-h-dvh">
        <RouteMotion>{children}</RouteMotion>
        {/* On phones, clear the bottom tab bar (and any sticky save bar). */}
        <Toaster position="bottom-right" mobileOffset={{ bottom: 136 }} />
      </body>
    </html>
  );
}
