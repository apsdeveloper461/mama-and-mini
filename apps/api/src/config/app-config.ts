import { Global, Module } from '@nestjs/common';
import { Env, loadEnv } from './env';

/** Typed, validated configuration. Inject `AppConfig` instead of reading process.env. */
export class AppConfig {
  constructor(readonly env: Env) {}

  get isDeployed(): boolean {
    return this.env.APP_ENV === 'staging' || this.env.APP_ENV === 'production';
  }

  get isProduction(): boolean {
    return this.env.APP_ENV === 'production';
  }
}

@Global()
@Module({
  providers: [{ provide: AppConfig, useFactory: () => new AppConfig(loadEnv()) }],
  exports: [AppConfig],
})
export class ConfigModule {}
