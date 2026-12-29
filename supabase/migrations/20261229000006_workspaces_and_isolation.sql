-- 1. Create public.workspaces table
create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 60),
  type text not null check (type in ('personal', 'work')),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.workspaces enable row level security;
revoke all on public.workspaces from anon;
grant select, insert, update, delete on public.workspaces to authenticated;

drop policy if exists "workspaces_select_own" on public.workspaces;
create policy "workspaces_select_own" on public.workspaces
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "workspaces_insert_own" on public.workspaces;
create policy "workspaces_insert_own" on public.workspaces
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "workspaces_update_own" on public.workspaces;
create policy "workspaces_update_own" on public.workspaces
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "workspaces_delete_own" on public.workspaces;
create policy "workspaces_delete_own" on public.workspaces
  for delete to authenticated
  using ((select auth.uid()) = user_id);

create index if not exists idx_workspaces_user_updated on public.workspaces (user_id, updated_at desc);
create index if not exists idx_workspaces_user_active on public.workspaces (user_id) where deleted_at is null;

drop trigger if exists workspaces_set_updated_at on public.workspaces;
create trigger workspaces_set_updated_at
  before update on public.workspaces
  for each row execute function private.set_updated_at();

-- Enforce max 3 active workspaces per account atomically across devices
create or replace function private.enforce_workspace_limit()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  active_count integer;
begin
  if new.deleted_at is null then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('workspaces:' || new.user_id::text));
    select count(*)
    into active_count
    from public.workspaces
    where user_id = new.user_id
      and deleted_at is null
      and id <> new.id;

    if active_count >= 3 then
      raise exception 'Maximum of 3 workspaces allowed per account.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists workspaces_enforce_limit on public.workspaces;
create trigger workspaces_enforce_limit
  before insert or update of deleted_at, user_id on public.workspaces
  for each row execute function private.enforce_workspace_limit();

-- Prevent soft-deleting the user's last remaining active workspace
create or replace function private.guard_workspace_soft_delete()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  remaining_count integer;
begin
  if old.deleted_at is null and new.deleted_at is not null then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('workspaces:' || new.user_id::text));
    select count(*)
    into remaining_count
    from public.workspaces
    where user_id = new.user_id
      and deleted_at is null
      and id <> new.id;

    if remaining_count < 1 then
      raise exception 'You cannot delete your only workspace.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists workspaces_guard_soft_delete on public.workspaces;
create trigger workspaces_guard_soft_delete
  before update of deleted_at on public.workspaces
  for each row execute function private.guard_workspace_soft_delete();

-- 2. Add workspace_id column to all workspace-owned tables
alter table public.notes
  add column if not exists workspace_id uuid references public.workspaces (id) on delete cascade;

alter table public.note_pages
  add column if not exists workspace_id uuid references public.workspaces (id) on delete cascade;

alter table public.todo_groups
  add column if not exists workspace_id uuid references public.workspaces (id) on delete cascade;

alter table public.todos
  add column if not exists workspace_id uuid references public.workspaces (id) on delete cascade;

alter table public.alarms
  add column if not exists workspace_id uuid references public.workspaces (id) on delete cascade;

alter table public.calendar_events
  add column if not exists workspace_id uuid references public.workspaces (id) on delete cascade;

-- 3. Backfill existing accounts with a default 'Personal Workspace' and attach existing rows
--    without overwriting updated_at timestamps.
insert into public.workspaces (user_id, name, type)
select u.id, 'Personal Workspace', 'personal'
from auth.users u
where not exists (
  select 1 from public.workspaces w where w.user_id = u.id
);

alter table public.notes disable trigger notes_set_updated_at;
alter table public.note_pages disable trigger note_pages_set_updated_at;
alter table public.todo_groups disable trigger todo_groups_set_updated_at;
alter table public.todos disable trigger todos_set_updated_at;
alter table public.alarms disable trigger alarms_set_updated_at;
alter table public.calendar_events disable trigger calendar_events_set_updated_at;

update public.notes n
set workspace_id = (
  select w.id from public.workspaces w
  where w.user_id = n.user_id and w.deleted_at is null
  order by w.created_at asc
  limit 1
)
where n.workspace_id is null;

update public.note_pages np
set workspace_id = coalesce(
  (select n.workspace_id from public.notes n where n.id = np.note_id),
  (
    select w.id from public.workspaces w
    where w.user_id = np.user_id and w.deleted_at is null
    order by w.created_at asc
    limit 1
  )
)
where np.workspace_id is null;

update public.todo_groups tg
set workspace_id = (
  select w.id from public.workspaces w
  where w.user_id = tg.user_id and w.deleted_at is null
  order by w.created_at asc
  limit 1
)
where tg.workspace_id is null;

update public.todos t
set workspace_id = (
  select w.id from public.workspaces w
  where w.user_id = t.user_id and w.deleted_at is null
  order by w.created_at asc
  limit 1
)
where t.workspace_id is null;

update public.alarms a
set workspace_id = (
  select w.id from public.workspaces w
  where w.user_id = a.user_id and w.deleted_at is null
  order by w.created_at asc
  limit 1
)
where a.workspace_id is null;

update public.calendar_events ce
set workspace_id = (
  select w.id from public.workspaces w
  where w.user_id = ce.user_id and w.deleted_at is null
  order by w.created_at asc
  limit 1
)
where ce.workspace_id is null;

alter table public.notes enable trigger notes_set_updated_at;
alter table public.note_pages enable trigger note_pages_set_updated_at;
alter table public.todo_groups enable trigger todo_groups_set_updated_at;
alter table public.todos enable trigger todos_set_updated_at;
alter table public.alarms enable trigger alarms_set_updated_at;
alter table public.calendar_events enable trigger calendar_events_set_updated_at;

-- 4. Enforce NOT NULL and add workspace indexes
alter table public.notes alter column workspace_id set not null;
alter table public.note_pages alter column workspace_id set not null;
alter table public.todo_groups alter column workspace_id set not null;
alter table public.todos alter column workspace_id set not null;
alter table public.alarms alter column workspace_id set not null;
alter table public.calendar_events alter column workspace_id set not null;

create index if not exists idx_notes_workspace_updated on public.notes (workspace_id, updated_at desc);
create index if not exists idx_notes_user_workspace on public.notes (user_id, workspace_id);

create index if not exists idx_note_pages_workspace_updated on public.note_pages (workspace_id, updated_at desc);
create index if not exists idx_note_pages_user_workspace on public.note_pages (user_id, workspace_id);

create index if not exists idx_todo_groups_workspace_updated on public.todo_groups (workspace_id, updated_at desc);
create index if not exists idx_todo_groups_user_workspace on public.todo_groups (user_id, workspace_id);

create index if not exists idx_todos_workspace_updated on public.todos (workspace_id, updated_at desc);
create index if not exists idx_todos_user_workspace on public.todos (user_id, workspace_id);

create index if not exists idx_alarms_workspace_updated on public.alarms (workspace_id, updated_at desc);
create index if not exists idx_alarms_user_workspace on public.alarms (user_id, workspace_id);

create index if not exists idx_calendar_events_workspace_updated on public.calendar_events (workspace_id, updated_at desc);
create index if not exists idx_calendar_events_user_workspace on public.calendar_events (user_id, workspace_id);

-- 5. Strengthen RLS insert/update policies to verify workspace ownership
drop policy if exists "notes_insert_own" on public.notes;
create policy "notes_insert_own" on public.notes
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.workspaces w
      where w.id = workspace_id and w.user_id = (select auth.uid())
    )
  );

drop policy if exists "notes_update_own" on public.notes;
create policy "notes_update_own" on public.notes
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.workspaces w
      where w.id = workspace_id and w.user_id = (select auth.uid())
    )
  );

drop policy if exists "note_pages_insert_own" on public.note_pages;
create policy "note_pages_insert_own" on public.note_pages
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.workspaces w
      where w.id = workspace_id and w.user_id = (select auth.uid())
    )
  );

drop policy if exists "note_pages_update_own" on public.note_pages;
create policy "note_pages_update_own" on public.note_pages
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.workspaces w
      where w.id = workspace_id and w.user_id = (select auth.uid())
    )
  );

drop policy if exists "todo_groups_insert_own" on public.todo_groups;
create policy "todo_groups_insert_own" on public.todo_groups
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.workspaces w
      where w.id = workspace_id and w.user_id = (select auth.uid())
    )
  );

drop policy if exists "todo_groups_update_own" on public.todo_groups;
create policy "todo_groups_update_own" on public.todo_groups
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.workspaces w
      where w.id = workspace_id and w.user_id = (select auth.uid())
    )
  );

drop policy if exists "todos_insert_own" on public.todos;
create policy "todos_insert_own" on public.todos
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.workspaces w
      where w.id = workspace_id and w.user_id = (select auth.uid())
    )
  );

drop policy if exists "todos_update_own" on public.todos;
create policy "todos_update_own" on public.todos
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.workspaces w
      where w.id = workspace_id and w.user_id = (select auth.uid())
    )
  );

drop policy if exists "alarms_insert_own" on public.alarms;
create policy "alarms_insert_own" on public.alarms
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.workspaces w
      where w.id = workspace_id and w.user_id = (select auth.uid())
    )
  );

drop policy if exists "alarms_update_own" on public.alarms;
create policy "alarms_update_own" on public.alarms
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.workspaces w
      where w.id = workspace_id and w.user_id = (select auth.uid())
    )
  );

drop policy if exists "calendar_events_insert_own" on public.calendar_events;
create policy "calendar_events_insert_own" on public.calendar_events
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.workspaces w
      where w.id = workspace_id and w.user_id = (select auth.uid())
    )
  );

drop policy if exists "calendar_events_update_own" on public.calendar_events;
create policy "calendar_events_update_own" on public.calendar_events
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.workspaces w
      where w.id = workspace_id and w.user_id = (select auth.uid())
    )
  );
