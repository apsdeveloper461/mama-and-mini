import type { AppRequest } from '../http/app-request';

/** Normalised `email` from a JSON body, or null when absent. */
function bodyEmail(req: AppRequest): string | null {
  const email = (req.body as { email?: unknown } | undefined)?.email;
  return typeof email === 'string' && email.trim() ? email.trim().toLowerCase() : null;
}

/** One bucket per email address, whatever IP the requests come from (null skips the rule). */
export const byBodyEmail = (req: AppRequest): string | null => bodyEmail(req);

/** One bucket per IP and email pair; falls back to the IP when there is no email. */
export const byIpAndBodyEmail = (req: AppRequest): string => {
  const email = bodyEmail(req);
  return email ? `${req.clientIp}:${email}` : req.clientIp;
};
