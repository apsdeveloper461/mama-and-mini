# @mm/api

NestJS modular monolith for Mama & Mini, deployed as a **Vercel Function** (`api/index.js` → `dist/serverless.js`).

## Local development

```bash
cp .env.example .env
pnpm --filter @mm/api dev
```

- Health: <http://localhost:4000/v1/health>
- Swagger UI: <http://localhost:4000/docs/store> and <http://localhost:4000/docs/admin> (disabled in production)

## Security model (docs/PLAN.md §9.3, §10)

- **Default deny.** Every route must carry exactly one of `@Public()`, `@CustomerAuth()`, `@AdminAuth([...permissions])` or `@SecretAuth(name)`. Routes without one are refused at runtime and fail the route-inventory test in CI.
- `/v1/admin/**` always requires the admin BFF key (`x-mm-bff-key`), even for the login flow.
- Admin permissions are loaded server-side per request; token claims never grant roles.
- New public routes must be added to `test/security/public-routes.snapshot.json` (reviewed change).
- Errors are RFC 9457 problem details with a stable `code` from `@mm/contracts`.

## Deploying to Vercel

Create a Vercel project with **Root Directory** `apps/api` (framework preset "Other"); `vercel.json` sets the install/build commands and rewrites every path to the function. Set the function region next to the Supabase project (see docs/PLAN.md D13) and add the variables from `.env.example` (with real secrets) plus the Upstash Redis credentials.

## OpenAPI

`pnpm --filter @mm/api build && pnpm --filter @mm/api openapi:export` regenerates `openapi/store.json` and `openapi/admin.json`. CI fails if they are stale.
