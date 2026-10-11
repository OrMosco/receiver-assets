-- Optional scheduler for archive_expired_properties().
--
-- The docker-compose Postgres image does not ship pg_cron, and pg_cron only
-- runs jobs from the database named in cron.database_name (often `postgres`).
-- The portable schedule is system cron calling `npm run archive` — see the README.
--
-- Use this file only on a server where pg_cron is installed and
-- shared_preload_libraries includes pg_cron. Run it as a superuser.
-- schedule_in_database (pg_cron 1.5+) runs the function in this app database
-- even when the extension itself lives in the postgres database.

CREATE EXTENSION IF NOT EXISTS pg_cron;

SELECT cron.schedule_in_database(
  'archive-expired-properties',
  '15 3 * * *',
  $$SELECT archive_expired_properties();$$,
  current_database()
);
