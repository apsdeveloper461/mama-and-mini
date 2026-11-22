import type { Request } from 'express';
import type { Principal } from '../security/principal';

/** Express request enriched by our middleware and guards. */
export interface AppRequest extends Request {
  /** Request ID (from pino-http genReqId), echoed in `x-request-id` and problem responses. */
  id: string;
  /** Which Next.js server called us, proven by its BFF key; null for direct callers. */
  bffClient: 'storefront' | 'admin' | null;
  /** Best-known client IP (forwarded by a verified BFF, else the platform's client IP). */
  clientIp: string;
  /**
   * True when a verified BFF called on its own behalf (no shopper IP forwarded), as it does for
   * cacheable catalog reads shared by every visitor.
   */
  serverCall: boolean;
  principal?: Principal;
}
