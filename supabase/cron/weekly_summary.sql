-- Run this only after deploying the weekly-summary Edge Function and configuring
-- the WEEKLY_CRON_SECRET and Resend variables in Supabase.
-- Replace URL and secret placeholders in Supabase Dashboard or CLI before execution.
-- pg_cron schedules in UTC; the Edge Function gates execution in Europe/Paris
-- (Sunday from 18:00, with retries until Monday 02:00 Paris time).

select cron.unschedule(jobid)
from cron.job
where jobname in (
  'repasensemble-weekly-summary',
  'repasensemble-weekly-summary-thursday',
  'repasensemble-weekly-summary-friday',
  'repasensemble-weekly-summary-sunday',
  'repasensemble-weekly-summary-monday'
);

select cron.schedule(
  'repasensemble-weekly-summary-sunday',
  '*/5 16-23 * * 0',
  $job$
  select net.http_post(
    url := 'https://rjcspcpjeoimnmpkmgbf.supabase.co/functions/v1/weekly-summary',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-weekly-cron-secret',
      (select decrypted_secret
       from vault.decrypted_secrets
       where name = 'weekly_cron_secret')
    ),
    body := '{}'::jsonb
  );
  $job$
);

select cron.schedule(
  'repasensemble-weekly-summary-monday',
  '*/5 0-1 * * 1',
  $$
  select net.http_post(
    url := 'https://rjcspcpjeoimnmpkmgbf.supabase.co/functions/v1/weekly-summary',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-weekly-cron-secret',
      (select decrypted_secret
       from vault.decrypted_secrets
       where name = 'weekly_cron_secret')
    ),
    body := '{}'::jsonb
  );
  $$
);
