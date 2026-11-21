import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { AppShell } from '@/components/shell/app-shell';
import { environmentLabel } from '@/lib/environment';

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  // Reading the request makes every admin page dynamic, so each response gets its own CSP nonce.
  await headers();
  return <AppShell environment={environmentLabel()}>{children}</AppShell>;
}
