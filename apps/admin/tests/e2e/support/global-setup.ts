import { connect, hashPassword, prepareE2eDatabase } from '@mm/test-utils';
import { E2E_DATABASE_NAME, TEST_ADMINS } from './env';

/** A fresh database for the admin end-to-end run: migrations, reference data and test-only admins. */
export default async function globalSetup(): Promise<void> {
  const url = await prepareE2eDatabase(E2E_DATABASE_NAME);
  const db = connect(url);
  for (const admin of Object.values(TEST_ADMINS)) {
    await db`
      INSERT INTO admin_users (id, email, name, role, status, password_hash)
      VALUES (gen_random_uuid(), ${admin.email}, ${admin.name}, ${admin.role}, 'active', ${await hashPassword(admin.password)})`;
  }
  await db.end();
}
