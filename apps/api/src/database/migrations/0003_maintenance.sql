-- Data-retention cleanup (docs/PLAN.md §14.4). Scheduled daily with pg_cron in each environment
-- (docs/runbooks/database.md). Every run records how many rows each task removed.
CREATE OR REPLACE FUNCTION mm_run_maintenance() RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
  affected integer;
BEGIN
  DELETE FROM admin_sessions
   WHERE coalesce(revoked_at, least(idle_expires_at, absolute_expires_at)) < now() - interval '30 days';
  GET DIAGNOSTICS affected = ROW_COUNT;
  INSERT INTO maintenance_runs (id, task, rows_affected) VALUES (gen_random_uuid(), 'admin_sessions', affected);

  DELETE FROM customer_sessions
   WHERE coalesce(revoked_at, least(idle_expires_at, absolute_expires_at)) < now() - interval '30 days';
  GET DIAGNOSTICS affected = ROW_COUNT;
  INSERT INTO maintenance_runs (id, task, rows_affected) VALUES (gen_random_uuid(), 'customer_sessions', affected);

  DELETE FROM admin_login_challenges WHERE expires_at < now() - interval '24 hours';
  GET DIAGNOSTICS affected = ROW_COUNT;
  INSERT INTO maintenance_runs (id, task, rows_affected) VALUES (gen_random_uuid(), 'admin_login_challenges', affected);

  DELETE FROM auth_tokens WHERE expires_at < now() - interval '24 hours';
  GET DIAGNOSTICS affected = ROW_COUNT;
  INSERT INTO maintenance_runs (id, task, rows_affected) VALUES (gen_random_uuid(), 'auth_tokens', affected);

  DELETE FROM admin_invites WHERE expires_at < now() - interval '30 days';
  GET DIAGNOSTICS affected = ROW_COUNT;
  INSERT INTO maintenance_runs (id, task, rows_affected) VALUES (gen_random_uuid(), 'admin_invites', affected);

  DELETE FROM carts WHERE expires_at < now();
  GET DIAGNOSTICS affected = ROW_COUNT;
  INSERT INTO maintenance_runs (id, task, rows_affected) VALUES (gen_random_uuid(), 'carts', affected);

  DELETE FROM jobs WHERE status = 'succeeded' AND updated_at < now() - interval '14 days';
  GET DIAGNOSTICS affected = ROW_COUNT;
  INSERT INTO maintenance_runs (id, task, rows_affected) VALUES (gen_random_uuid(), 'jobs', affected);

  DELETE FROM email_messages WHERE created_at < now() - interval '1 year';
  GET DIAGNOSTICS affected = ROW_COUNT;
  INSERT INTO maintenance_runs (id, task, rows_affected) VALUES (gen_random_uuid(), 'email_messages', affected);

  DELETE FROM maintenance_runs WHERE created_at < now() - interval '90 days';
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION mm_run_maintenance() FROM PUBLIC;
--> statement-breakpoint
SELECT mm_secure_tables();
