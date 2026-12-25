-- 1. Extend public.alarms with unacknowledged repeat-ring support
alter table public.alarms
  add column if not exists repeat_interval_mins smallint not null default 5 check (repeat_interval_mins between 0 and 60),
  add column if not exists retry_count smallint not null default 0 check (retry_count >= 0);

-- 2. Enable pg_cron and pg_net for 1-minute background Web Push dispatch
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

-- 3. Private cron helper reading Vault secrets ('pebble_dispatch_url' & 'pebble_cron_secret')
create or replace function private.dispatch_pebble_reminders()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  dispatch_url text;
  cron_secret text;
begin
  select decrypted_secret into dispatch_url
  from vault.decrypted_secrets
  where name = 'pebble_dispatch_url'
  limit 1;

  select decrypted_secret into cron_secret
  from vault.decrypted_secrets
  where name = 'pebble_cron_secret'
  limit 1;

  if dispatch_url is not null and dispatch_url <> '' and cron_secret is not null and cron_secret <> '' then
    perform net.http_post(
      url := dispatch_url,
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || cron_secret
      ),
      body := jsonb_build_object('triggered_at', now())
    );
  end if;
end;
$$;

revoke all on function private.dispatch_pebble_reminders() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'pebble-dispatch-reminders') then
    perform cron.unschedule('pebble-dispatch-reminders');
  end if;
end $$;

select cron.schedule(
  'pebble-dispatch-reminders',
  '* * * * *',
  $$select private.dispatch_pebble_reminders();$$
);
