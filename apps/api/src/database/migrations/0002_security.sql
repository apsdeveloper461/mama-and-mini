-- Database security baseline (docs/PLAN.md §8.4, §8.5).
--
-- 1. `mm_app` is the only role the API uses (through a LOGIN role that is a member of it, created
--    per environment — see docs/runbooks/database-roles.md). It can read/write operational tables,
--    but only INSERT/SELECT the append-only tables.
-- 2. Row Level Security is enabled on every table, with a single policy for `mm_app`. Supabase's
--    `anon` and `authenticated` roles get no privileges and no policies, so the Supabase Data API
--    can never read or write store data even if it is accidentally enabled.
-- 3. order_events, inventory_movements and audit_logs reject UPDATE, DELETE and TRUNCATE for every
--    role (a trigger, on top of the missing grants). Corrections are recorded as new rows.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mm_app') THEN
    CREATE ROLE mm_app NOLOGIN;
  END IF;
END
$$;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO mm_app;
--> statement-breakpoint
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO mm_app;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO mm_app;
--> statement-breakpoint
DO $$
DECLARE
  api_role text;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM %I', api_role);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I', api_role);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %I', api_role);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM %I', api_role);
    END IF;
  END LOOP;
END
$$;
--> statement-breakpoint
-- Re-run `SELECT mm_secure_tables();` at the end of every migration that creates tables.
CREATE OR REPLACE FUNCTION mm_secure_tables() RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
  t record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public' AND tablename = t.tablename AND policyname = 'mm_app_access'
    ) THEN
      EXECUTE format(
        'CREATE POLICY mm_app_access ON public.%I TO mm_app USING (true) WITH CHECK (true)',
        t.tablename
      );
    END IF;
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO mm_app', t.tablename);
  END LOOP;

  REVOKE UPDATE, DELETE, TRUNCATE
    ON public.order_events, public.inventory_movements, public.audit_logs
    FROM mm_app;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION mm_secure_tables() FROM PUBLIC;
--> statement-breakpoint
SELECT mm_secure_tables();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION mm_forbid_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Table % is append-only; record a new row instead', TG_TABLE_NAME
    USING ERRCODE = 'insufficient_privilege';
END
$$;
--> statement-breakpoint
CREATE TRIGGER order_events_append_only
  BEFORE UPDATE OR DELETE ON order_events
  FOR EACH ROW EXECUTE FUNCTION mm_forbid_mutation();
--> statement-breakpoint
CREATE TRIGGER order_events_no_truncate
  BEFORE TRUNCATE ON order_events
  FOR EACH STATEMENT EXECUTE FUNCTION mm_forbid_mutation();
--> statement-breakpoint
CREATE TRIGGER inventory_movements_append_only
  BEFORE UPDATE OR DELETE ON inventory_movements
  FOR EACH ROW EXECUTE FUNCTION mm_forbid_mutation();
--> statement-breakpoint
CREATE TRIGGER inventory_movements_no_truncate
  BEFORE TRUNCATE ON inventory_movements
  FOR EACH STATEMENT EXECUTE FUNCTION mm_forbid_mutation();
--> statement-breakpoint
CREATE TRIGGER audit_logs_append_only
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION mm_forbid_mutation();
--> statement-breakpoint
CREATE TRIGGER audit_logs_no_truncate
  BEFORE TRUNCATE ON audit_logs
  FOR EACH STATEMENT EXECUTE FUNCTION mm_forbid_mutation();
