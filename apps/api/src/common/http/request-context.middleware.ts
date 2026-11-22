import { Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Response } from 'express';
import { AppConfig } from '../../config/app-config';
import { AppRequest } from './app-request';
import { secureCompare } from './secure-compare';

export const BFF_KEY_HEADER = 'x-mm-bff-key';
export const CLIENT_IP_HEADER = 'x-mm-client-ip';

/**
 * Identifies which BFF (if any) is calling and resolves the client IP.
 * The forwarded client IP is trusted only from a caller holding a valid BFF key.
 */
@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  constructor(private readonly config: AppConfig) {}

  use(req: AppRequest, _res: Response, next: NextFunction): void {
    const key = header(req, BFF_KEY_HEADER);
    req.bffClient = secureCompare(key, this.config.env.BFF_KEY_STOREFRONT)
      ? 'storefront'
      : secureCompare(key, this.config.env.BFF_KEY_ADMIN)
        ? 'admin'
        : null;

    const forwarded = header(req, CLIENT_IP_HEADER);
    const platformIp = this.config.isDeployed ? header(req, 'x-real-ip') : undefined;
    req.clientIp = (req.bffClient && forwarded) || platformIp || req.ip || 'unknown';
    req.serverCall = req.bffClient !== null && !forwarded;
    next();
  }
}

function header(req: AppRequest, name: string): string | undefined {
  const value = req.headers[name];
  return Array.isArray(value) ? value[0] : value;
}
