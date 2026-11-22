import { safeNextPath } from '@mm/bff';

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export const param = (params: Record<string, string | string[] | undefined>, key: string) => {
  const value = params[key];
  return typeof value === 'string' ? value : undefined;
};

/** A same-site return path from `?next=`, or undefined. */
export function nextPath(params: Record<string, string | string[] | undefined>) {
  const next = param(params, 'next');
  return next ? safeNextPath(next, '/account') : undefined;
}

export const withNext = (path: string, next: string | undefined) =>
  next ? `${path}?next=${encodeURIComponent(next)}` : path;
