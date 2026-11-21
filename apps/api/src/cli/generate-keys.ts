/*
 * Prints a fresh Ed25519 key pair for JWT signing, formatted for an .env file or a hosting dashboard
 * (newlines escaped as \n). Run per environment and per audience; never reuse keys across them.
 *   pnpm --filter @mm/api build && pnpm --filter @mm/api keys:generate -- admin
 */
import { generateKeyPairSync } from 'node:crypto';

const audience = (process.argv[2] ?? 'admin').toUpperCase();
if (!['ADMIN', 'CUSTOMER'].includes(audience)) {
  console.error('Usage: keys:generate -- admin|customer');
  process.exit(1);
}

const { privateKey, publicKey } = generateKeyPairSync('ed25519', {
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});
const escape = (pem: string) => pem.trim().replace(/\n/g, '\\n');
const kid = `${audience.toLowerCase()}-${new Date().toISOString().slice(0, 10)}`;

process.stdout.write(
  `JWT_${audience}_PRIVATE_KEY="${escape(privateKey)}"\nJWT_${audience}_PUBLIC_KEY="${escape(publicKey)}"\nJWT_${audience}_KID=${kid}\n`,
);
