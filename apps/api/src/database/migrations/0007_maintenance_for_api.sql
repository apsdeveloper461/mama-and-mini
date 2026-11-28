-- The daily retention cleanup (0003) can now be started by the API itself, through its
-- secret-protected /v1/internal/maintenance/run endpoint, for databases without pg_cron (Neon with
-- an outside scheduler such as Upstash QStash). The API role may run this one function and nothing
-- else new: the function only deletes expired rows from tables the role can already write to.
GRANT EXECUTE ON FUNCTION mm_run_maintenance() TO mm_app;
