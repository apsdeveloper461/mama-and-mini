import { connect, hashPassword, prepareE2eDatabase } from '@mm/test-utils';
import { E2E_DATABASE_NAME, TEST_ADMIN, TEST_CUSTOMERS } from './env';
import { StoreAdmin } from './store-admin';

/** A fresh database for the storefront end-to-end run: migrations, reference data, test accounts. */
export default async function globalSetup(): Promise<void> {
  const url = await prepareE2eDatabase(E2E_DATABASE_NAME);
  const db = connect(url);
  for (const customer of Object.values(TEST_CUSTOMERS)) {
    await db`
      INSERT INTO customers (id, email, name, phone_e164, password_hash)
      VALUES (gen_random_uuid(), ${customer.email}, ${customer.name}, '+923001234567',
              ${await hashPassword(customer.password)})`;
  }
  await db`
    INSERT INTO admin_users (id, email, name, role, status, password_hash)
    VALUES (gen_random_uuid(), ${TEST_ADMIN.email}, ${TEST_ADMIN.name}, ${TEST_ADMIN.role}, 'active',
            ${await hashPassword(TEST_ADMIN.password)})`;
  await db.end();
  // One staff session for the whole run: the API allows five sign-ins per account every 15
  // minutes, and test files plus their retries would go past that. Workers inherit this variable.
  process.env.E2E_ADMIN_TOKEN = await StoreAdmin.createSessionToken();
}
