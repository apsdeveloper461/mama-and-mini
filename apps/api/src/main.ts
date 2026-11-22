import { createApp } from './bootstrap';
import { AppConfig } from './config/app-config';

// Local development only: load apps/api/.env when present (Vercel injects env vars itself).
try {
  process.loadEnvFile('.env');
} catch {
  // no .env file — rely on the process environment
}

async function main(): Promise<void> {
  const app = await createApp();
  app.enableShutdownHooks();
  const { PORT } = app.get(AppConfig).env;
  await app.listen(PORT);
}

void main();
