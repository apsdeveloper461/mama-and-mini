/**
 * Admin permissions (docs/PLAN.md §10.4). The API enforces these on every admin route;
 * the admin app uses them only to hide controls (never as security).
 */
export const PERMISSIONS = [
  'dashboard:read',
  'order:read',
  'order:update_status',
  'order:edit',
  'order:cancel',
  'order:export',
  'order:correct',
  'customer:read',
  'customer:read_pii',
  'customer:manage',
  'product:read',
  'product:write',
  'product:publish',
  'product:import',
  'inventory:read',
  'inventory:adjust',
  'catalog:structure',
  'content:write',
  'review:moderate',
  'promo:read',
  'promo:write',
  'settings:shipping',
  'settings:write',
  'audit:read',
  'admin_user:manage',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const ADMIN_ROLES = [
  'owner',
  'store_manager',
  'catalog_manager',
  'order_agent',
  'viewer',
] as const;

export type AdminRole = (typeof ADMIN_ROLES)[number];

export const ROLE_LABELS: Record<AdminRole, string> = {
  owner: 'Owner',
  store_manager: 'Store Manager',
  catalog_manager: 'Catalog Manager',
  order_agent: 'Order Agent',
  viewer: 'Viewer',
};

const CATALOG_WRITE: Permission[] = [
  'product:write',
  'product:publish',
  'product:import',
  'inventory:adjust',
  'catalog:structure',
  'content:write',
  'review:moderate',
];

const READ_BASICS: Permission[] = ['dashboard:read', 'product:read', 'inventory:read'];

export const ROLE_PERMISSIONS: Record<AdminRole, readonly Permission[]> = {
  owner: PERMISSIONS,
  store_manager: PERMISSIONS.filter(
    (p) => !['order:correct', 'settings:write', 'admin_user:manage'].includes(p),
  ),
  catalog_manager: [...READ_BASICS, ...CATALOG_WRITE],
  order_agent: [
    ...READ_BASICS,
    'order:read',
    'order:update_status',
    'order:edit',
    'customer:read',
    'customer:read_pii',
  ],
  viewer: [...READ_BASICS, 'order:read', 'customer:read', 'promo:read'],
};

export function roleHasPermission(role: AdminRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}
