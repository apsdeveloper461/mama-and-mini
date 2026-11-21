import { ROLE_LABELS, type AdminMe } from '@mm/contracts';
import type { ReactNode } from 'react';
import { AppShell } from '@/components/shell/app-shell';
import { adminApiOrSignIn } from '@/lib/api';
import { environmentLabel } from '@/lib/environment';

/** Every dashboard page renders per request (fresh session check and its own CSP nonce). */
export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const me = await adminApiOrSignIn<AdminMe>('/v1/admin/auth/me');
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
