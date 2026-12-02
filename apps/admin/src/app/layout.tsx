import { resolveColor } from '@mm/design-tokens';
import { Toaster } from '@mm/ui';
import type { Metadata, Viewport } from 'next';
import { Bricolage_Grotesque, Plus_Jakarta_Sans } from 'next/font/google';
import type { ReactNode } from 'react';
import { RouteMotion } from '@/components/shell/route-motion';
import './globals.css';

const bricolage = Bricolage_Grotesque({
  subsets: ['latin'],
  variable: '--font-bricolage',
  display: 'swap',
});
const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-jakarta',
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
    <html lang="en" className={`${bricolage.variable} ${jakarta.variable}`}>
      <body className="min-h-dvh">
        <RouteMotion>{children}</RouteMotion>
        {/* On phones, clear the bottom tab bar (and any sticky save bar). */}
        <Toaster position="bottom-right" mobileOffset={{ bottom: 136 }} />
      </body>
    </html>
  );
}
