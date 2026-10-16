-- Daily archive on Supabase. pg_cron is available on hosted Supabase.
--
-- 1. In the dashboard open Database → Extensions and enable pg_cron.
-- 2. Open the SQL editor (or psql with the direct / session connection) and run this file.
--    The job runs inside this project database as the postgres role.
--
-- The transaction pooler cannot install the extension. Use the direct connection
-- or the SQL editor. Re-running this file replaces the job with the same name.

CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;

SELECT cron.unschedule(jobid)
FROM cron.job
WHERE jobname = 'archive-expired-properties';

SELECT cron.schedule(
  'archive-expired-properties',
  '15 3 * * *',
  $$SELECT public.archive_expired_properties();$$
);
