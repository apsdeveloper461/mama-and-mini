# Vercel deployment runbook

Three Vercel projects deploy from this repository: team `mehboob-alams-projects`, functions in `bom1`
(Mumbai), on the newest Node version the root `package.json` `engines` allows. `main` is production
and `dev` is staging. Each has its own domains and its own variables (docs/PLAN.md §14.1).

| App        | Vercel project        | Root directory    | main (Production)                    | dev (Preview)                            |
| ---------- | --------------------- | ----------------- | ------------------------------------ | ---------------------------------------- |
| Storefront | `mama-and-mini`       | `apps/storefront` | https://mamaandmini-store.vercel.app | https://mamaandmini-store-dev.vercel.app |
| Admin      | `mama-and-mini-admin` | `apps/admin`      | https://mamaandmini-admin.vercel.app | https://mamaandmini-admin-dev.vercel.app |
| API        | `mama-and-mini-api`   | `apps/api`        | https://mamaandmini-api.vercel.app   | https://mamaandmini-api-dev.vercel.app   |

The custom `.pk` domains (`www.`, `admin.`, `api.mamaandmini.pk` and their staging names) replace
these once DNS is set up. When they change, update the URL variables listed below.

## How each app deploys

- **Storefront and admin:** Vercel's Git integration. A push to `main` builds Production. A push to
  `dev` builds a Preview and moves the `-dev` domain to it. Feature branches get Preview URLs that use
  the dev values. `apps/<app>/vercel.json` installs from the repository root and builds with Turborepo.
- **API:** never built by Vercel's Git integration (`apps/api/vercel.json`), because migrations must run
  first. `.github/workflows/deploy-api.yml` migrates, then deploys with the Vercel CLI on pushes to
  `dev` (staging) and `main` (production), and points `mamaandmini-api-dev.vercel.app` at the new dev
  deployment. It skips itself until the GitHub environment below is complete.

## Variables

Every variable is a plain (viewable) value. Production holds the main values and Preview holds the
dev values. Nothing is shared between the two, including generated keys. Copies live in each app's
gitignored `.env.vercel.main` and `.env.vercel.dev` files. Values set to `CHANGE_ME` come from your
own accounts:

| Variable (project)                                         | Where it comes from                                                       |
| ---------------------------------------------------------- | ------------------------------------------------------------------------- |
| `DATABASE_URL` (API)                                       | Supabase transaction pooler, `mm_api` role (docs/runbooks/database.md §2) |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (API)          | Supabase → Project Settings → API keys                                    |
| `MEDIA_ORIGINS` (admin)                                    | The same `https://<project-ref>.supabase.co`                              |
| `RESEND_API_KEY` (API)                                     | Resend → API Keys, one per environment                                    |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` (API) | Upstash → Redis database → REST API                                       |

Use the staging Supabase project and keys for Preview, and the production ones for Production. These
values must match across projects in the same environment: `BFF_KEY_STOREFRONT` and
`REVALIDATE_SECRET` (API and storefront), and `BFF_KEY_ADMIN` (API and admin).

**After changing a variable, redeploy.** A deployment keeps the values it was built with. For the
storefront or admin, use Deployments → ⋯ → Redeploy. For the API, re-run the Deploy API workflow.

## GitHub environments (API deploys)

`staging` (dev) and `production` (main) each hold:

| Name                     | Kind     | Value                                                                        |
| ------------------------ | -------- | ---------------------------------------------------------------------------- |
| `VERCEL_ORG_ID`          | secret   | `team_GmMdHwk051crtY3yuHaL67Of`                                              |
| `VERCEL_API_PROJECT_ID`  | secret   | `prj_X7Kd8onLLfpRziAtaOvxBYVi4aX2`                                           |
| `API_STAGING_DOMAIN`     | variable | `mamaandmini-api-dev.vercel.app` (staging only)                              |
| `VERCEL_TOKEN`           | secret   | a token from vercel.com/account/tokens, scoped to the team                   |
| `MIGRATION_DATABASE_URL` | secret   | Supabase owner (`postgres`) connection, session pooler (never put in Vercel) |

## Manual API deploy (first deploy, or when Actions is unavailable)

Run this from the repository root. `.vercelignore` keeps local `.env*` files and build output out of
the upload.

```bash
vercel link --yes --project mama-and-mini-api
vercel deploy --yes                       # dev: then point the dev domain at it
vercel alias set <deployment-url> mamaandmini-api-dev.vercel.app
vercel deploy --yes --prod                # main (from an up-to-date main checkout)
```

Run migrations against the target database before deploying code that needs them
(`MIGRATION_DATABASE_URL=… pnpm --filter @mm/api db:migrate`).

## Deployment protection

Vercel Authentication is off for the API and the storefront. The API is called server-to-server and by
Supabase's scheduler, and the storefront receives the API's cache-refresh calls. On the admin, previews
(including `mamaandmini-admin-dev`) stay behind Vercel login, and the production admin relies on its own
sign-in.
