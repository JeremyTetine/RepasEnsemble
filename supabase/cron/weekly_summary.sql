-- Run this only after deploying the weekly-summary Edge Function and configuring
-- the WEEKLY_CRON_SECRET and Resend variables in Supabase.
-- pg_cron schedules in UTC; the Edge Function gates execution in Europe/Paris
-- (Thursday 11:00-14:00 Paris for reminders; Sunday from 18:00 Paris,
-- with retries until Monday 02:00 Paris time for the previous-period recap).
-- The cron fires slightly wider than the Paris window (from 15:00 UTC on Sunday
-- through 02:59 UTC on Monday, and Thursday 08:00-12:59 UTC for reminders)
-- so the schedule stays correct across summer/winter DST changes. The Edge
-- Function is the authoritative Europe/Paris gate.
select cron.unschedule(jobid)
from cron.job
where jobname in (
    'repasensemble-weekly-summary',
    'repasensemble-weekly-reminder-thursday',
    'repasensemble-weekly-summary-thursday',
    'repasensemble-weekly-summary-friday',
    'repasensemble-weekly-summary-sunday',
    'repasensemble-weekly-summary-monday'
  );
select cron.schedule(
    'repasensemble-weekly-summary-sunday',
    '*/5 15-23 * * 0',
    $job$
    select net.http_post(
        url := 'https://rjcspcpjeoimnmpkmgbf.supabase.co/functions/v1/weekly-summary',
        headers := jsonb_build_object(
          'Content-Type',
          'application/json',
          'x-weekly-cron-secret',
          (
            select decrypted_secret
            from vault.decrypted_secrets
            where name = 'weekly_cron_secret'
          )
        ),
        body := '{}'::jsonb
      );
$job$
);
select cron.schedule(
    'repasensemble-weekly-reminder-thursday',
    '*/5 8-12 * * 4',
    $job$
    select net.http_post(
        url := 'https://rjcspcpjeoimnmpkmgbf.supabase.co/functions/v1/weekly-summary',
        headers := jsonb_build_object(
          'Content-Type',
          'application/json',
          'x-weekly-cron-secret',
          (
            select decrypted_secret
            from vault.decrypted_secrets
            where name = 'weekly_cron_secret'
          )
        ),
        body := '{}'::jsonb
      );
$job$
);
select cron.schedule(
    'repasensemble-weekly-summary-monday',
    '*/5 0-2 * * 1',
    $job$
    select net.http_post(
        url := 'https://rjcspcpjeoimnmpkmgbf.supabase.co/functions/v1/weekly-summary',
        headers := jsonb_build_object(
          'Content-Type',
          'application/json',
          'x-weekly-cron-secret',
          (
            select decrypted_secret
            from vault.decrypted_secrets
            where name = 'weekly_cron_secret'
          )
        ),
        body := '{}'::jsonb
      );
$job$
);