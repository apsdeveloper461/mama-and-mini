import { test as setup } from '@playwright/test';
import { STORAGE_STATE } from './support/env';
import { signInAs } from './support/session';

/** Signs the shared accounts in once per run and saves their sessions for the other tests. */
for (const who of ['owner', 'viewer'] as const) {
  setup(`sign in the shared ${who} account`, async ({ browser }) => {
    const context = await browser.newContext();
    await signInAs(context, who);
    await context.storageState({ path: STORAGE_STATE[who] });
    await context.close();
  });
}
