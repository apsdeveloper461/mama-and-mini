/*
 * Invites the first Owner (docs/PLAN.md §10.4). Run once per environment:
 *   pnpm --filter @mm/api build
 *   pnpm --filter @mm/api bootstrap-owner -- --email owner@example.com --name "Store Owner"
 * Emails a single-use, 24-hour link to set a password. Refuses if an active Owner already exists.
 * Nothing secret is printed (locally the email itself is printed by the console email sender).
 */
import { NestFactory } from '@nestjs/core';
import { emailSchema } from '@mm/contracts';
import { AppModule } from '../app.module';
import { AdminInvitesService } from '../modules/auth/admin-invites.service';

function argument(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function main(): Promise<void> {
  try {
    process.loadEnvFile('.env');
  } catch {
    // deployed environments pass variables directly
  }
  const email = emailSchema.parse(argument('email'));
  const name = argument('name')?.trim();
  if (!name) throw new Error('Pass --name "Full Name"');

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });
  try {
    const result = await app.get(AdminInvitesService).bootstrapOwner(email, name);
    console.warn(
      `Owner invite sent to ${email}. The link expires ${result.expiresAt.toISOString()}.`,
    );
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
