import 'server-only';
import type { AdminMe, Permission } from '@mm/contracts';
import { cache } from 'react';
import { adminApiOrSignIn } from './api';

/** The signed-in admin, fetched once per request and shared by the layout and pages. */
export const getMe = cache(() => adminApiOrSignIn<AdminMe>('/v1/admin/auth/me'));

/** UX only: hides actions a role can't use. The API enforces every permission itself. */
export const can = (me: AdminMe, permission: Permission) => me.permissions.includes(permission);
