import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ExpressAdapter, NestExpressApplication } from '@nestjs/platform-express';
import { SwaggerModule } from '@nestjs/swagger';
import type { Express } from 'express';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { AppConfig } from './config/app-config';
import { buildOpenApiDocuments } from './openapi/openapi';

export const GLOBAL_PREFIX = 'v1';

/** Shared HTTP setup for local server, Vercel Function and tests. */
export function configureApp(app: NestExpressApplication): void {
  const config = app.get(AppConfig);
  app.useLogger(app.get(Logger));
  app.setGlobalPrefix(GLOBAL_PREFIX);
  app.set('trust proxy', true);
  app.disable('x-powered-by');
  app.use(helmet({ contentSecurityPolicy: { directives: { defaultSrc: ["'none'"] } } }));
  app.useBodyParser('json', { limit: '1mb' });
  const publicReads = {
    // Browsers may read the public catalog directly; everything authenticated goes through the BFFs.
    origin: [config.env.STOREFRONT_ORIGIN],
    methods: ['GET', 'HEAD'],
    credentials: false,
    maxAge: 600,
  };
  // Local image storage stands in for Supabase, which the admin uploads to from the browser.
  const localUploads = {
    origin: [new URL(config.env.ADMIN_APP_URL).origin, config.env.STOREFRONT_ORIGIN],
    methods: ['GET', 'HEAD', 'PUT'],
    allowedHeaders: ['content-type'],
    credentials: false,
    maxAge: 600,
  };
  app.enableCors((req: { url?: string }, callback) =>
    callback(
      null,
      config.env.STORAGE_DRIVER === 'local' &&
        req.url?.startsWith(`/${GLOBAL_PREFIX}/local-storage/`)
        ? localUploads
        : publicReads,
    ),
  );

  if (config.env.SWAGGER_ENABLED) {
    const { store, admin } = buildOpenApiDocuments(app);
    SwaggerModule.setup('docs/store', app, store);
    SwaggerModule.setup('docs/admin', app, admin);
  }
}

export async function createApp(adapter?: ExpressAdapter): Promise<NestExpressApplication> {
  const app = adapter
    ? await NestFactory.create<NestExpressApplication>(AppModule, adapter, { bufferLogs: true })
    : await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true });
  configureApp(app);
  return app;
}

export type { Express, INestApplication };
