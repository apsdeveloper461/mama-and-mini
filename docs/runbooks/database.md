# Database runbook (Supabase Postgres)

One Supabase project per environment: **staging** and **production**. The API uses Postgres and Storage only — Supabase Auth, the Data API (PostgREST) and Realtime are not used.

## 1. Project setup (once per environment)

1. Create the Supabase project in the region chosen for the API (docs/PLAN.md D13).
2. **Settings → API → Data API**: turn the Data API off. (Even if it is on, the `anon` and `authenticated` roles have no privileges and no RLS policies on store tables — migration `0002_security` enforces that.)
3. Run the first deploy (`deploy-api.yml`) — it applies migrations and the reference seed using `MIGRATION_DATABASE_URL`.

## 2. API login role (least privilege)

Migrations create `mm_app` (NOLOGIN) with read/write on operational tables and insert/select only on `order_events`, `inventory_movements` and `audit_logs`. Create a login role for the API that inherits it — in the SQL editor:

```sql
-- generate the password with: openssl rand -base64 32
CREATE ROLE mm_api LOGIN PASSWORD '<strong-random-password>' IN ROLE mm_app;
ALTER ROLE mm_api SET statement_timeout = '5s';
ALTER ROLE mm_api SET idle_in_transaction_session_timeout = '15s';
```

`DATABASE_URL` for the API (Vercel env var) uses the **transaction pooler** (port 6543); the pooler username is `<role>.<project-ref>`:

```
postgres://mm_api.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres
```

`MIGRATION_DATABASE_URL` (GitHub environment secret only, never in Vercel) uses the owner (`postgres`) role through the **session pooler** (port 5432) or the direct connection.

## 3. Job scheduler (pg_cron + pg_net)

On Neon (no `pg_net`), use Upstash QStash instead: see docs/runbooks/scheduler.md.

The API has no long-running worker. Supabase calls the jobs tick every minute and runs the retention cleanup daily. In the SQL editor (replace the URL and secret per environment):

```sql
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- Same value as the API's JOBS_TICK_SECRET
SELECT vault.create_secret('<JOBS_TICK_SECRET>', 'mm_jobs_tick_secret');

SELECT cron.schedule('mm-jobs-tick', '* * * * *', $$
  SELECT net.http_post(
    url := 'https://<api-host>/v1/internal/jobs/tick',
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'x-mm-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'mm_jobs_tick_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
$$);

-- Daily retention cleanup at 03:15 PKT (22:15 UTC)
SELECT cron.schedule('mm-maintenance', '15 22 * * *', $$ SELECT mm_run_maintenance(); $$);
```

Check runs with `SELECT * FROM cron.job_run_details ORDER BY start_time DESC LIMIT 20;` and the API's `jobs` table (`status`, `attempts`, `last_error`).

## 4. Local development

```bash
docker compose up -d
cp apps/api/.env.example apps/api/.env
pnpm --filter @mm/api build
pnpm --filter @mm/api db:migrate
```

`pnpm --filter @mm/api test` creates a throwaway database per test file on the same server.

## 5. Changing the schema

1. Edit `apps/api/src/database/schema/*.ts`.
2. `pnpm --filter @mm/api db:generate --name=<change>` and review the SQL.
3. Hand-written SQL (functions, triggers, grants): `pnpm --filter @mm/api exec drizzle-kit generate --custom --name=<change>`.
4. Any migration that creates tables ends with `SELECT mm_secure_tables();` (RLS + `mm_app` policy + grants). The database tests fail if a table is left without RLS.
5. Breaking changes use expand → migrate code → contract, so the running API and the new schema stay compatible during deploys.

## 6. Backups

Supabase Free has no usable managed backups; production should move to Supabase Pro before launch (daily backups, PITR optional). Until then, and in addition, run a nightly `pg_dump` (see docs/PLAN.md §14.2). Storage objects are not included in database backups.
