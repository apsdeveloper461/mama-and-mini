import { Injectable } from '@nestjs/common';
import {
  errors,
  importPKCS8,
  importSPKI,
  jwtVerify,
  SignJWT,
  type CryptoKey,
  type JWTPayload,
} from 'jose';
import { AppConfig } from '../../config/app-config';
import { uuidv7 } from '../../database/ids';
import { AppError } from '../../common/errors/app-error';

export const ADMIN_ACCESS_TTL_SECONDS = 10 * 60;
const ALGORITHM = 'EdDSA';

export interface AccessClaims {
  sub: string;
  sid: string;
}

/**
 * Signs and verifies admin access tokens (Ed25519). Customer tokens will use a separate key pair, so a
 * customer token can never pass admin verification even if an audience check were wrong (PLAN §9.3).
 */
@Injectable()
export class AdminTokenSigner {
  private keys: Promise<{ privateKey: CryptoKey; publicKey: CryptoKey }> | undefined;

  constructor(private readonly config: AppConfig) {}

  private loadKeys() {
    this.keys ??= Promise.all([
      importPKCS8(this.config.env.JWT_ADMIN_PRIVATE_KEY, ALGORITHM),
      importSPKI(this.config.env.JWT_ADMIN_PUBLIC_KEY, ALGORITHM),
    ]).then(([privateKey, publicKey]) => ({ privateKey, publicKey }));
    return this.keys;
  }

  async sign(claims: AccessClaims): Promise<{ token: string; expiresAt: Date }> {
    const { privateKey } = await this.loadKeys();
    const now = Math.floor(Date.now() / 1000);
    const expiresAt = new Date((now + ADMIN_ACCESS_TTL_SECONDS) * 1000);
    const token = await new SignJWT({ sid: claims.sid })
      .setProtectedHeader({ alg: ALGORITHM, kid: this.config.env.JWT_ADMIN_KID, typ: 'JWT' })
      .setSubject(claims.sub)
      .setIssuer(this.config.env.JWT_ISSUER)
      .setAudience('admin')
      .setIssuedAt(now)
      .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
      .setJti(uuidv7())
      .sign(privateKey);
    return { token, expiresAt };
  }

  async verify(token: string): Promise<AccessClaims> {
    const { publicKey } = await this.loadKeys();
    let payload: JWTPayload;
    try {
      ({ payload } = await jwtVerify(token, publicKey, {
        algorithms: [ALGORITHM],
        issuer: this.config.env.JWT_ISSUER,
        audience: 'admin',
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
