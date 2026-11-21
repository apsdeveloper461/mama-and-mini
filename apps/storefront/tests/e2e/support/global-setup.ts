import { connect, hashPassword, prepareE2eDatabase } from '@mm/test-utils';
import { E2E_DATABASE_NAME, TEST_CUSTOMERS } from './env';

/** A fresh database for the storefront end-to-end run: migrations, reference data, test customers. */
export default async function globalSetup(): Promise<void> {
  const url = await prepareE2eDatabase(E2E_DATABASE_NAME);
  const db = connect(url);
  for (const customer of Object.values(TEST_CUSTOMERS)) {
    await db`
      INSERT INTO customers (id, email, name, phone_e164, password_hash)
      VALUES (gen_random_uuid(), ${customer.email}, ${customer.name}, '+923001234567',
              ${await hashPassword(customer.password)})`;
  }
  await db.end();
}
