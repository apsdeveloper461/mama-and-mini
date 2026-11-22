import { ROLE_LABELS } from '@mm/contracts';
import type { ReactNode } from 'react';
import { AppShell } from '@/components/shell/app-shell';
import { environmentLabel } from '@/lib/environment';
import { getMe } from '@/lib/me';

/** Every dashboard page renders per request (fresh session check and its own CSP nonce). */
export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const me = await getMe();
  return (
    <AppShell
      environment={environmentLabel()}
      user={{
        name: me.name,
        email: me.email,
        roleLabel: ROLE_LABELS[me.role],
        isOwner: me.role === 'owner',
        permissions: me.permissions,
        emailVerificationOnLogin: me.emailVerificationOnLogin,
      }}
    >
      {children}
    </AppShell>
  );
}
