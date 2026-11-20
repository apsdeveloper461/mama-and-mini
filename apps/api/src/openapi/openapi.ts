import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import { cleanupOpenApiDoc } from 'nestjs-zod';

function baseConfig(title: string, description: string) {
  return new DocumentBuilder()
    .setTitle(title)
    .setDescription(description)
    .setVersion('1')
    .addServer('/', 'This deployment')
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }, 'customer')
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }, 'admin')
    .addApiKey({ type: 'apiKey', in: 'header', name: 'x-mm-bff-key' }, 'bff-key')
    .build();
}

function filterPaths(document: OpenAPIObject, keep: (path: string) => boolean): OpenAPIObject {
  const paths = Object.fromEntries(Object.entries(document.paths).filter(([path]) => keep(path)));
  return { ...document, paths };
}

/**
 * Two documents from one codebase (docs/PLAN.md §9.4): the Store API (public + customer) and the
 * Admin API. Internal and webhook routes are excluded from both.
 */
export function buildOpenApiDocuments(app: INestApplication): {
  store: OpenAPIObject;
  admin: OpenAPIObject;
} {
  const isInternal = (path: string) =>
    path.startsWith('/v1/internal') || path.startsWith('/v1/webhooks');
  const isAdmin = (path: string) => path.startsWith('/v1/admin');

  const store = cleanupOpenApiDoc(
    SwaggerModule.createDocument(
      app,
      baseConfig(
        'Mama & Mini — Store API',
        'Public catalog, cart, checkout and customer account endpoints.',
      ),
    ),
  );
  const admin = cleanupOpenApiDoc(
    SwaggerModule.createDocument(
      app,
      baseConfig(
        'Mama & Mini — Admin API',
        'Admin dashboard endpoints. Every route requires the admin BFF key.',
      ),
    ),
  );

  return {
    store: filterPaths(store, (path) => !isAdmin(path) && !isInternal(path)),
    admin: filterPaths(admin, (path) => isAdmin(path)),
  };
}
