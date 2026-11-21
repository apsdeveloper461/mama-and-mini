import type { INestApplication } from '@nestjs/common';
import type { AdminRole } from '@mm/contracts';
import { DATABASE, type Database } from '../../src/database/database.module';
import { adminUsers } from '../../src/database/schema';
import { AdminSessionsService } from '../../src/modules/auth/admin-sessions.service';
import { AdminTokenSigner } from '../../src/modules/auth/jwt';

/**
 * An active admin with the given role and a real session + access token, without going through the
 * sign-in flow (covered by test/auth). Use for tests of other admin features.
 */
export async function adminWithToken(
  app: INestApplication,
  role: AdminRole,
): Promise<{ id: string; token: string }> {
  const db = app.get<Database>(DATABASE);
  const [admin] = await db
    .insert(adminUsers)
    .values({
      email: `${role}.${Math.random().toString(36).slice(2, 10)}@example.test`,
      name: `${role} tester`,
      role,
      status: 'active',
      passwordHash: 'not-used-in-these-tests',
    })
    .returning();
  const session = await app
    .get(AdminSessionsService)
    .create(admin!.id, { ip: '127.0.0.1', userAgent: 'vitest' });
  const { token } = await app
    .get(AdminTokenSigner)
    .sign({ sub: admin!.id, sid: session.sessionId });
  return { id: admin!.id, token };
}
