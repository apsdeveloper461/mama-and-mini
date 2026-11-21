/* Writes openapi/store.json and openapi/admin.json for the generated API client and CI drift check. */
import { generateKeyPairSync } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createApp } from '../bootstrap';
import { buildOpenApiDocuments } from '../openapi/openapi';

const placeholder = 'openapi-export-placeholder-secret-0000000000';
process.env.APP_ENV ??= 'test';
process.env.BFF_KEY_STOREFRONT ??= `${placeholder}-storefront`;
process.env.BFF_KEY_ADMIN ??= `${placeholder}-admin`;
process.env.JOBS_TICK_SECRET ??= `${placeholder}-jobs`;
process.env.DATABASE_URL ??= 'postgres://openapi:export@localhost:5432/unused';
process.env.OTP_HMAC_SECRET ??= `${placeholder}-otp`;
for (const audience of ['ADMIN', 'CUSTOMER']) {
  if (process.env[`JWT_${audience}_PRIVATE_KEY`]) continue;
  const keys = generateKeyPairSync('ed25519', {
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });
  process.env[`JWT_${audience}_PRIVATE_KEY`] = keys.privateKey;
  process.env[`JWT_${audience}_PUBLIC_KEY`] = keys.publicKey;
}
process.env.SWAGGER_ENABLED = 'false';

async function main(): Promise<void> {
  const app = await createApp();
  await app.init();
  const { store, admin } = buildOpenApiDocuments(app);
  const outDir = resolve(__dirname, '../../openapi');
  mkdirSync(outDir, { recursive: true });
  writeFileSync(resolve(outDir, 'store.json'), `${JSON.stringify(store, null, 2)}\n`);
  writeFileSync(resolve(outDir, 'admin.json'), `${JSON.stringify(admin, null, 2)}\n`);
  await app.close();
  console.warn(`OpenAPI documents written to ${outDir}`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
