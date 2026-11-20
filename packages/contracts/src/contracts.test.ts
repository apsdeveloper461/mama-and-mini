import { describe, expect, it } from 'vitest';
import {
  ADMIN_ROLES,
  PERMISSIONS,
  ROLE_PERMISSIONS,
  adminPageQuerySchema,
  pageMeta,
  problemType,
  roleHasPermission,
  sortSchema,
} from './index';

describe('role permissions (PLAN §10.4)', () => {
  it('gives the owner every permission', () => {
    expect([...ROLE_PERMISSIONS.owner].sort()).toEqual([...PERMISSIONS].sort());
  });

  it('keeps team management and global settings owner-only', () => {
    for (const role of ADMIN_ROLES.filter((r) => r !== 'owner')) {
      expect(roleHasPermission(role, 'admin_user:manage'), role).toBe(false);
      expect(roleHasPermission(role, 'settings:write'), role).toBe(false);
      expect(roleHasPermission(role, 'order:correct'), role).toBe(false);
    }
  });

  it('lets order agents work orders but not catalog or exports', () => {
    expect(roleHasPermission('order_agent', 'order:update_status')).toBe(true);
    expect(roleHasPermission('order_agent', 'customer:read_pii')).toBe(true);
    expect(roleHasPermission('order_agent', 'product:write')).toBe(false);
    expect(roleHasPermission('order_agent', 'order:export')).toBe(false);
    expect(roleHasPermission('order_agent', 'order:cancel')).toBe(false);
  });

  it('keeps viewers read-only and away from PII', () => {
    const writes = ROLE_PERMISSIONS.viewer.filter((p) => !p.endsWith(':read'));
    expect(writes).toEqual([]);
    expect(roleHasPermission('viewer', 'customer:read_pii')).toBe(false);
  });

  it('only references known permissions', () => {
    for (const role of ADMIN_ROLES) {
      for (const permission of ROLE_PERMISSIONS[role]) expect(PERMISSIONS).toContain(permission);
    }
  });
});

describe('pagination & sorting', () => {
  it('defaults and caps page size', () => {
    expect(adminPageQuerySchema.parse({})).toEqual({ page: 1, pageSize: 25 });
    expect(adminPageQuerySchema.safeParse({ pageSize: '500' }).success).toBe(false);
    expect(pageMeta(2, 25, 51)).toEqual({ page: 2, pageSize: 25, total: 51, totalPages: 3 });
  });

  it('parses an allowlisted sort expression', () => {
    const schema = sortSchema(['placedAt', 'total'] as const, '-placedAt');
    expect(schema.parse(undefined)).toEqual([{ field: 'placedAt', direction: 'desc' }]);
    expect(schema.parse('total,-placedAt')).toEqual([
      { field: 'total', direction: 'asc' },
      { field: 'placedAt', direction: 'desc' },
    ]);
    expect(schema.safeParse('password').success).toBe(false);
  });
});

describe('problem types', () => {
  it('builds stable problem type URLs', () => {
    expect(problemType('PROMO_MIN_SUBTOTAL')).toBe(
      'https://api.mamaandmini.pk/problems/promo-min-subtotal',
    );
  });
});
