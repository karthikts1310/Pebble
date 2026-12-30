-- Create public.meetings table for Meeting Recorder persistence and cross-device sync
create table if not exists public.meetings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  title text not null default 'Untitled meeting',
  status text not null default 'paused'
    check (status in ('ready', 'connecting', 'recording', 'paused', 'completed', 'reconnecting', 'finishing')),
  duration_ms integer not null default 0 check (duration_ms >= 0),
  segments jsonb not null default '[]'::jsonb,
  chat jsonb not null default '[]'::jsonb,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.meetings enable row level security;
revoke all on public.meetings from anon, authenticated;
grant select, insert, update, delete on table public.meetings to authenticated;

drop policy if exists "meetings_select_own" on public.meetings;
create policy "meetings_select_own" on public.meetings
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "meetings_insert_own" on public.meetings;
create policy "meetings_insert_own" on public.meetings
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.workspaces w
      where w.id = workspace_id and w.user_id = (select auth.uid())
    )
  );

drop policy if exists "meetings_update_own" on public.meetings;
create policy "meetings_update_own" on public.meetings
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.workspaces w
      where w.id = workspace_id and w.user_id = (select auth.uid())
    )
  );

drop policy if exists "meetings_delete_own" on public.meetings;
create policy "meetings_delete_own" on public.meetings
  for delete to authenticated
  using ((select auth.uid()) = user_id);

create index if not exists idx_meetings_user_updated on public.meetings (user_id, updated_at desc);
create index if not exists idx_meetings_workspace_updated on public.meetings (workspace_id, updated_at desc);
create index if not exists idx_meetings_user_workspace on public.meetings (user_id, workspace_id);

drop trigger if exists meetings_set_updated_at on public.meetings;
create trigger meetings_set_updated_at
  before update on public.meetings
  for each row execute function private.set_updated_at();
