-- Extend public.calendar_events with reminder support (none | push | alarm) and notification scheduling
alter table public.calendar_events
  add column if not exists reminder_type text not null default 'none'
    check (reminder_type in ('none', 'push', 'alarm')),
  add column if not exists reminder_offset_mins integer not null default 0
    check (reminder_offset_mins >= 0),
  add column if not exists next_notify_at timestamptz,
  add column if not exists notified_at timestamptz;

create index if not exists idx_calendar_events_notify_pending
  on public.calendar_events (next_notify_at)
  where next_notify_at is not null and notified_at is null and deleted_at is null;
