import { Injectable, RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { DiscoveryService, MetadataScanner, Reflector } from '@nestjs/core';
import type { Permission } from '@mm/contracts';
import { AUTH_KIND_KEY, AuthKind, PERMISSIONS_KEY, SECRET_NAME_KEY } from './auth.decorators';

export interface RouteInfo {
  method: string;
  path: string;
  auth: AuthKind | null;
  permissions: readonly Permission[] | 'any-admin' | null;
  secret: string | null;
}

const GLOBAL_PREFIX = 'v1';

/** Lists every HTTP route with its auth metadata — used by the security tests and docs. */
@Injectable()
export class RouteInventory {
  constructor(
    private readonly discovery: DiscoveryService,
    private readonly scanner: MetadataScanner,
    private readonly reflector: Reflector,
  ) {}

  list(): RouteInfo[] {
    const routes: RouteInfo[] = [];
    for (const wrapper of this.discovery.getControllers()) {
      const { instance, metatype } = wrapper;
      if (!instance || !metatype) continue;
      const controllerPaths = toArray(Reflect.getMetadata(PATH_METADATA, metatype));
      const prototype = Object.getPrototypeOf(instance) as Record<string, unknown>;

      for (const name of this.scanner.getAllMethodNames(prototype)) {
        const handler = prototype[name] as (...args: unknown[]) => unknown;
        const methodPath = Reflect.getMetadata(PATH_METADATA, handler) as
          string | string[] | undefined;
        const requestMethod = Reflect.getMetadata(METHOD_METADATA, handler) as
          RequestMethod | undefined;
        if (methodPath === undefined || requestMethod === undefined) continue;

        const targets = [handler, metatype];
        const auth = this.reflector.getAllAndOverride<AuthKind>(AUTH_KIND_KEY, targets) ?? null;
        const permissions = this.reflector.getAllAndOverride(PERMISSIONS_KEY, targets) ?? null;
        const secret = this.reflector.getAllAndOverride<string>(SECRET_NAME_KEY, targets) ?? null;

        for (const controllerPath of controllerPaths) {
          for (const path of toArray(methodPath)) {
            routes.push({
              method: RequestMethod[requestMethod],
              path: normalise(`/${GLOBAL_PREFIX}/${controllerPath}/${path}`),
              auth,
              permissions,
              secret,
            });
          }
        }
      }
    }
    return routes.sort((a, b) => `${a.path} ${a.method}`.localeCompare(`${b.path} ${b.method}`));
  }
}

function toArray(value: string | string[] | undefined): string[] {
  if (value === undefined) return [''];
  return Array.isArray(value) ? value : [value];
}

function normalise(path: string): string {
  const cleaned = path.replace(/\/+/g, '/');
  return cleaned.length > 1 ? cleaned.replace(/\/$/, '') : cleaned;
}
