import type { IncomingMessage, ServerResponse } from 'node:http';
import { ExpressAdapter } from '@nestjs/platform-express';
import express, { type Express } from 'express';
import { createApp } from './bootstrap';

let server: Promise<Express> | undefined;

async function bootstrap(): Promise<Express> {
  const instance = express();
  const app = await createApp(new ExpressAdapter(instance));
  await app.init();
  return instance;
}

/**
 * Vercel Function handler. The Nest application is created once per function instance and reused
 * across warm invocations to keep cold-start cost off most requests.
 */
export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  server ??= bootstrap().catch((error: unknown) => {
    server = undefined;
    throw error;
  });
  const app = await server;
  app(req, res);
}
