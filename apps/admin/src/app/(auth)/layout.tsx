import { headers } from 'next/headers';
import type { ReactNode } from 'react';

/** Centered card layout for sign-in and invite pages (rendered per request for the CSP nonce). */
export default async function AuthLayout({ children }: { children: ReactNode }) {
  await headers();
  return (
    <main id="main" className="grid min-h-dvh place-items-center bg-mama px-4 py-10">
      <div className="w-full max-w-[440px] rounded-xl bg-surface p-6 shadow-e2 sm:p-8">
        {children}
      </div>
    </main>
  );
}
