-- Private schema for internal trigger helpers (not exposed via Data API)
create schema if not exists private;

-- Reusable updated_at trigger function (SECURITY INVOKER)
create or replace function private.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1. profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  timezone text not null default 'UTC',
  week_start smallint not null default 0 check (week_start in (0, 1)),
  date_format text not null default 'MMM D, YYYY' check (date_format in ('MMM D, YYYY', 'DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD')),
  time_format text not null default '12h' check (time_format in ('12h', '24h')),
  sound_enabled boolean not null default true,
  vibration_enabled boolean not null default true,
  welcome_dismissed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
revoke all on public.profiles from anon;
grant select, insert, update, delete on public.profiles to authenticated;

create policy "profiles_select_own" on public.profiles
  for select to authenticated
  using ((select auth.uid()) = id);

create policy "profiles_insert_own" on public.profiles
  for insert to authenticated
  with check ((select auth.uid()) = id);

create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create policy "profiles_delete_own" on public.profiles
  for delete to authenticated
  using ((select auth.uid()) = id);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function private.set_updated_at();

-- Auto-create profile row on auth.users signup (in private schema so not callable via RPC)
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function private.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- 2. notes
create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null default 'Untitled Note',
  icon text,
  color text not null default '#580CF1',
  is_pinned boolean not null default false,
  sort_order integer not null default 0,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.notes enable row level security;
revoke all on public.notes from anon;
grant select, insert, update, delete on public.notes to authenticated;

create policy "notes_select_own" on public.notes
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "notes_insert_own" on public.notes
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "notes_update_own" on public.notes
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "notes_delete_own" on public.notes
  for delete to authenticated using ((select auth.uid()) = user_id);

create index if not exists idx_notes_user_updated on public.notes (user_id, updated_at desc);
create trigger notes_set_updated_at
  before update on public.notes
  for each row execute function private.set_updated_at();

-- 3. note_pages
create table if not exists public.note_pages (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references public.notes (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null default 'Overview',
  content_json jsonb not null default '{}'::jsonb,
  content_text text not null default '',
  sort_order integer not null default 0,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.note_pages enable row level security;
revoke all on public.note_pages from anon;
grant select, insert, update, delete on public.note_pages to authenticated;

create policy "note_pages_select_own" on public.note_pages
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "note_pages_insert_own" on public.note_pages
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "note_pages_update_own" on public.note_pages
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "note_pages_delete_own" on public.note_pages
  for delete to authenticated using ((select auth.uid()) = user_id);

create index if not exists idx_note_pages_note_id on public.note_pages (note_id);
create index if not exists idx_note_pages_user_updated on public.note_pages (user_id, updated_at desc);
create trigger note_pages_set_updated_at
  before update on public.note_pages
  for each row execute function private.set_updated_at();

-- 4. todos
create table if not exists public.todos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  note_page_id uuid references public.note_pages (id) on delete set null,
  title text not null,
  details text not null default '',
  is_completed boolean not null default false,
  completed_at timestamptz,
  due_at timestamptz,
  has_time boolean not null default false,
  priority smallint not null default 0 check (priority between 0 and 3),
  reminder_type text not null default 'none' check (reminder_type in ('none', 'push', 'alarm')),
  reminder_offset_mins integer not null default 0 check (reminder_offset_mins >= 0),
  next_notify_at timestamptz,
  notified_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.todos enable row level security;
revoke all on public.todos from anon;
grant select, insert, update, delete on public.todos to authenticated;

create policy "todos_select_own" on public.todos
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "todos_insert_own" on public.todos
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "todos_update_own" on public.todos
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "todos_delete_own" on public.todos
  for delete to authenticated using ((select auth.uid()) = user_id);

create index if not exists idx_todos_note_page_id on public.todos (note_page_id) where note_page_id is not null;
create index if not exists idx_todos_user_updated on public.todos (user_id, updated_at desc);
create index if not exists idx_todos_notify_pending on public.todos (next_notify_at)
  where next_notify_at is not null and notified_at is null and is_completed = false and deleted_at is null;
create trigger todos_set_updated_at
  before update on public.todos
  for each row execute function private.set_updated_at();

-- 5. alarms
create table if not exists public.alarms (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  time_of_day time not null,
  timezone text not null default 'UTC',
  rrule text,
  next_trigger_at timestamptz,
  is_active boolean not null default true,
  sound_preset text not null default 'chime' check (sound_preset in ('chime', 'pulse', 'bell', 'vibrate')),
  snooze_minutes integer not null default 10 check (snooze_minutes between 1 and 120),
  last_triggered_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.alarms enable row level security;
revoke all on public.alarms from anon;
grant select, insert, update, delete on public.alarms to authenticated;

create policy "alarms_select_own" on public.alarms
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "alarms_insert_own" on public.alarms
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "alarms_update_own" on public.alarms
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "alarms_delete_own" on public.alarms
  for delete to authenticated using ((select auth.uid()) = user_id);

create index if not exists idx_alarms_user_updated on public.alarms (user_id, updated_at desc);
create index if not exists idx_alarms_active_next on public.alarms (next_trigger_at)
  where is_active = true and next_trigger_at is not null and deleted_at is null;
create trigger alarms_set_updated_at
  before update on public.alarms
  for each row execute function private.set_updated_at();

-- 6. calendar_events
create table if not exists public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  description text not null default '',
  start_at timestamptz not null,
  end_at timestamptz,
  all_day boolean not null default false,
  color text not null default '#580CF1',
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.calendar_events enable row level security;
revoke all on public.calendar_events from anon;
grant select, insert, update, delete on public.calendar_events to authenticated;

create policy "calendar_events_select_own" on public.calendar_events
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "calendar_events_insert_own" on public.calendar_events
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "calendar_events_update_own" on public.calendar_events
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "calendar_events_delete_own" on public.calendar_events
  for delete to authenticated using ((select auth.uid()) = user_id);

create index if not exists idx_calendar_events_user_updated on public.calendar_events (user_id, updated_at desc);
create index if not exists idx_calendar_events_user_start on public.calendar_events (user_id, start_at) where deleted_at is null;
create trigger calendar_events_set_updated_at
  before update on public.calendar_events
  for each row execute function private.set_updated_at();

-- 7. push_subscriptions
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  device_label text not null default 'Web Device',
  created_at timestamptz not null default now()
);

alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon;
grant select, insert, update, delete on public.push_subscriptions to authenticated;

create policy "push_subscriptions_select_own" on public.push_subscriptions
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "push_subscriptions_insert_own" on public.push_subscriptions
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "push_subscriptions_update_own" on public.push_subscriptions
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "push_subscriptions_delete_own" on public.push_subscriptions
  for delete to authenticated using ((select auth.uid()) = user_id);

create index if not exists idx_push_subscriptions_user_id on public.push_subscriptions (user_id);
