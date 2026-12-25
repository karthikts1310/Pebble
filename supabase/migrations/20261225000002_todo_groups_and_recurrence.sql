-- 1. Create todo_groups table for custom task grouping/sections
create table if not exists public.todo_groups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  color text not null default '#580CF1',
  sort_order integer not null default 0,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.todo_groups enable row level security;
revoke all on public.todo_groups from anon;
grant select, insert, update, delete on public.todo_groups to authenticated;

create policy "todo_groups_select_own" on public.todo_groups
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "todo_groups_insert_own" on public.todo_groups
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "todo_groups_update_own" on public.todo_groups
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "todo_groups_delete_own" on public.todo_groups
  for delete to authenticated using ((select auth.uid()) = user_id);

create index if not exists idx_todo_groups_user_updated on public.todo_groups (user_id, updated_at desc);

drop trigger if exists todo_groups_set_updated_at on public.todo_groups;
create trigger todo_groups_set_updated_at
  before update on public.todo_groups
  for each row execute function private.set_updated_at();

-- 2. Extend todos with rrule (recurring), group_id, and sort_order
alter table public.todos
  add column if not exists rrule text,
  add column if not exists group_id uuid references public.todo_groups (id) on delete set null,
  add column if not exists sort_order integer not null default 0;

create index if not exists idx_todos_group_id on public.todos (group_id)
  where group_id is not null and deleted_at is null;
