import { Injectable } from '@nestjs/common';
import type { CryptoKey, JWTPayload } from 'jose';
import { AppConfig } from '../../config/app-config';
import { uuidv7 } from '../../database/ids';
import { AppError } from '../../common/errors/app-error';

export const ADMIN_ACCESS_TTL_SECONDS = 10 * 60;
export const CUSTOMER_ACCESS_TTL_SECONDS = 15 * 60;
const ALGORITHM = 'EdDSA';

/**
 * jose is ESM-only and this API compiles to CommonJS. Loading it with import() instead of require()
 * works on every Node runtime, including Vercel's function loader, which rejects require() of ESM.
 */
let jose: Promise<typeof import('jose')> | undefined;
const loadJose = () => (jose ??= import('jose'));

export interface AccessClaims {
  sub: string;
  sid: string;
}

interface SignerSettings {
  audience: 'admin' | 'storefront';
  ttlSeconds: number;
  privateKeyPem: string;
  publicKeyPem: string;
  kid: string;
  issuer: string;
}

/**
 * Signs and verifies access tokens (Ed25519). Admin and customer tokens use separate key pairs and
 * audiences, so a customer token can never pass admin verification even if an audience check were
 * wrong (docs/PLAN.md §9.3, §10.3).
 */
abstract class AccessTokenSigner {
  private keys: Promise<{ privateKey: CryptoKey; publicKey: CryptoKey }> | undefined;

  protected abstract settings(): SignerSettings;

  private loadKeys() {
    const { privateKeyPem, publicKeyPem } = this.settings();
    this.keys ??= loadJose()
      .then(({ importPKCS8, importSPKI }) =>
        Promise.all([importPKCS8(privateKeyPem, ALGORITHM), importSPKI(publicKeyPem, ALGORITHM)]),
      )
      .then(([privateKey, publicKey]) => ({ privateKey, publicKey }));
    return this.keys;
  }

  async sign(claims: AccessClaims): Promise<{ token: string; expiresAt: Date }> {
    const { audience, ttlSeconds, kid, issuer } = this.settings();
    const [{ SignJWT }, { privateKey }] = await Promise.all([loadJose(), this.loadKeys()]);
    const now = Math.floor(Date.now() / 1000);
    const expiresAt = new Date((now + ttlSeconds) * 1000);
    const token = await new SignJWT({ sid: claims.sid })
      .setProtectedHeader({ alg: ALGORITHM, kid, typ: 'JWT' })
      .setSubject(claims.sub)
      .setIssuer(issuer)
      .setAudience(audience)
      .setIssuedAt(now)
      .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
      .setJti(uuidv7())
      .sign(privateKey);
    return { token, expiresAt };
  }

  async verify(token: string): Promise<AccessClaims> {
    const { audience, issuer } = this.settings();
    const [{ errors, jwtVerify }, { publicKey }] = await Promise.all([loadJose(), this.loadKeys()]);
    let payload: JWTPayload;
    try {
      ({ payload } = await jwtVerify(token, publicKey, {
        algorithms: [ALGORITHM],
        issuer,
        audience,
        requiredClaims: ['sub', 'sid', 'exp', 'iat'],
      }));
    } catch (error) {
      if (error instanceof errors.JWTExpired)
        throw new AppError('SESSION_EXPIRED', 'Your session expired.');
      throw new AppError('TOKEN_INVALID', 'Sign in again to continue.');
    }
    if (typeof payload.sub !== 'string' || typeof payload.sid !== 'string') {
      throw new AppError('TOKEN_INVALID', 'Sign in again to continue.');
    }
    return { sub: payload.sub, sid: payload.sid };
  }
}

@Injectable()
export class AdminTokenSigner extends AccessTokenSigner {
  constructor(private readonly config: AppConfig) {
    super();
  }

  protected settings(): SignerSettings {
    const env = this.config.env;
    return {
      audience: 'admin',
      ttlSeconds: ADMIN_ACCESS_TTL_SECONDS,
      privateKeyPem: env.JWT_ADMIN_PRIVATE_KEY,
      publicKeyPem: env.JWT_ADMIN_PUBLIC_KEY,
      kid: env.JWT_ADMIN_KID,
      issuer: env.JWT_ISSUER,
    };
  }
}

@Injectable()
export class CustomerTokenSigner extends AccessTokenSigner {
  constructor(private readonly config: AppConfig) {
    super();
  }

  protected settings(): SignerSettings {
    const env = this.config.env;
    return {
      audience: 'storefront',
      ttlSeconds: CUSTOMER_ACCESS_TTL_SECONDS,
      privateKeyPem: env.JWT_CUSTOMER_PRIVATE_KEY,
      publicKeyPem: env.JWT_CUSTOMER_PUBLIC_KEY,
      kid: env.JWT_CUSTOMER_KID,
      issuer: env.JWT_ISSUER,
    };
  }
}
