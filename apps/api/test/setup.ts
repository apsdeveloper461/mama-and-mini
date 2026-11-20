import 'reflect-metadata';

process.env.APP_ENV = 'test';
process.env.BFF_KEY_STOREFRONT = 'test-storefront-bff-key-0123456789abcdef';
process.env.BFF_KEY_ADMIN = 'test-admin-bff-key-0123456789abcdef-xyz';
process.env.JOBS_TICK_SECRET = 'test-jobs-tick-secret-0123456789abcdef';
process.env.SWAGGER_ENABLED = 'false';
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;
