import type { Provider, Type } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/bootstrap';

export const STOREFRONT_KEY = 'test-storefront-bff-key-0123456789abcdef';
export const ADMIN_KEY = 'test-admin-bff-key-0123456789abcdef-xyz';
export const JOBS_SECRET = 'test-jobs-tick-secret-0123456789abcdef';

export async function createTestApp(
  options: {
    controllers?: Type[];
    overrides?: Array<{ provide: unknown; useValue: unknown }>;
  } = {},
): Promise<NestExpressApplication> {
  let builder = Test.createTestingModule({
    imports: [AppModule],
    controllers: options.controllers ?? [],
  });
  for (const override of options.overrides ?? []) {
    builder = builder.overrideProvider(override.provide as Provider).useValue(override.useValue);
  }
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ bufferLogs: true });
  configureApp(app);
  await app.init();
  return app;
}
