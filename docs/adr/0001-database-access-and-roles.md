# ADR 0001 — Database access, roles and jobs

**Status:** accepted · **Date:** 2026-11-21

## Context

The plan (docs/PLAN.md §8, D6, D7) calls for Drizzle migrations, least-privilege database roles, append-only audit tables and a job outbox that works without a long-running worker (the API runs as a Vercel Function).

## Decisions

1. **Admin role → permission mapping lives in code** (`packages/contracts/src/permissions.ts`), not in `roles`/`role_permissions` tables. An admin's role and status are still loaded from the database on every request, so revocation and role changes are immediate; the mapping changes only through reviewed pull requests and is unit-tested. This removes a class of drift between seeded rows and code.
2. **One NOLOGIN application role, `mm_app`.** Each environment creates a LOGIN role (`mm_api`) inheriting it (docs/runbooks/database.md). The jobs tick uses the same role; a separate jobs role added little.
3. **RLS on every table, one policy for `mm_app`.** Supabase's `anon`/`authenticated` roles have no grants and no policies. `mm_secure_tables()` is re-run at the end of every migration that creates tables; the database tests fail otherwise.
4. **Append-only tables** (`order_events`, `inventory_movements`, `audit_logs`): no UPDATE/DELETE/TRUNCATE grants for `mm_app`, plus a trigger that rejects those operations for every role.
5. **UUIDv7 primary keys generated in the API** (`src/database/ids.ts`), because Postgres 18's `uuidv7()` is not available on all Supabase projects.
6. **Jobs:** a `jobs` table written in the same transaction as the business change; executed right after the response via `waitUntil`, and otherwise by `/v1/internal/jobs/tick`, which Supabase `pg_cron` + `pg_net` calls every minute. Claims use `FOR UPDATE SKIP LOCKED`; retries back off 1 min → 6 h.

## Consequences

- Adding a permission or changing a role's permissions is a code change with tests and review.
- Creating the `mm_api` login role and the `pg_cron` schedule are one-time manual steps per environment.
