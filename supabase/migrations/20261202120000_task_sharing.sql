-- Task sharing: a task's creator can share it with other users by email.
-- Everyone sees and edits the same task; each recipient picks where it
-- goes on their own boards; the creator can unshare at any time.
--
-- Model
-- -----
-- There is one tasks row, owned by the creator. Nothing is copied, so
-- there's no sync to drift: title, description, priority, dates,
-- completion and subtasks are the same row for everyone. What differs per
-- person lives in two new tables:
--
--   task_shares            The creator's side: "this task is shared with
--                          <email>". Only the creator can read or delete
--                          these rows. Rows are only created by share_task().
--   task_share_placements  The recipient's side: one row per recipient
--                          holding *their* project/column/position/
--                          archived state for the task. Only that recipient
--                          can read or update it. column_id null = in the
--                          recipient's inbox (staging area).
--
-- Why two tables: sharing replies the same way whether or not the email
-- has an account, so the share box can't be used to find out who is
-- registered. If the creator could read recipient_id, a null there would
-- give that answer away. The creator only ever sees the email they typed.
-- A share to an email with no (confirmed) account waits in task_shares and
-- is picked up when someone confirms that address (claim trigger below).
--
-- Tags and note links stay personal. Each user tags a shared task with
-- their own tags (task_tags rows carry the tagger's user_id and are only
-- visible to them), and a recipient never sees the creator's note.
--
-- Access
-- ------
-- * tasks:    recipients get SELECT and UPDATE through a placement. A
--             trigger stops anyone but the owner changing the owner's
--             placement and structure fields (project, column, position,
--             archived, note, recurrence, owner). Only the owner can delete.
-- * subtasks: anyone with access to the task can read, add, edit and
--             delete them. A subtask's user_id is always the task owner's
--             (set by trigger), so the owner keeps every subtask, including
--             ones a recipient added, and unsharing leaves nothing behind.
-- * Recurring tasks can't be shared, and a shared task can't be made
--   recurring: the next occurrence would be a new task the recipients
--   don't have.
--
-- Unsharing deletes the task_shares row; its placement goes with it
-- (cascade), and so do the recipient's tag links on the task. A recipient
-- who declines or removes the task deletes their placement, and the share
-- row goes too, so the creator can share it again later.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.task_shares (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null,
  owner_id uuid not null references auth.users (id) on delete cascade,
  recipient_email text not null,
  created_at timestamptz not null default now(),
  constraint task_shares_task_id_fkey
    foreign key (task_id) references public.tasks (id) on delete cascade,
  constraint task_shares_task_email_unique unique (task_id, recipient_email),
  constraint task_shares_email_normalized check (recipient_email = lower(btrim(recipient_email))),
  constraint task_shares_email_length check (char_length(recipient_email) between 3 and 254)
);

create index task_shares_owner_id_idx on public.task_shares (owner_id);
create index task_shares_recipient_email_idx on public.task_shares (recipient_email);

create table public.task_share_placements (
  share_id uuid primary key,
  task_id uuid not null,
  recipient_id uuid not null references auth.users (id) on delete cascade,
  project_id uuid references public.projects (id) on delete set null,
  column_id uuid references public.columns (id) on delete set null,
  position integer not null default 0,
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint task_share_placements_share_id_fkey
    foreign key (share_id) references public.task_shares (id) on delete cascade,
  constraint task_share_placements_task_id_fkey
    foreign key (task_id) references public.tasks (id) on delete cascade,
  constraint task_share_placements_task_recipient_unique unique (task_id, recipient_id),
  constraint task_share_placements_placed_together
    check ((project_id is null) = (column_id is null))
);

-- The board query (a project's active placements) and the inbox (unplaced).
create index task_share_placements_board_idx
  on public.task_share_placements (recipient_id, project_id)
  where not is_archived;
create index task_share_placements_inbox_idx
  on public.task_share_placements (recipient_id)
  where column_id is null;
create index task_share_placements_column_position_idx
  on public.task_share_placements (column_id, position);
create index task_share_placements_project_id_idx on public.task_share_placements (project_id);

create trigger set_task_share_placements_updated_at
  before update on public.task_share_placements
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Placement integrity
-- ---------------------------------------------------------------------------

-- project_id always follows column_id, from the recipient's own columns, so
-- clients never send it and can't point it anywhere else. Moving out of a
-- column (or the column/project being deleted, via ON DELETE SET NULL)
-- puts the task back in the inbox rather than losing it.
create or replace function public.set_task_share_placement_project()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.column_id is null then
    new.project_id := null;
  else
    select c.project_id into new.project_id
    from public.columns c
    where c.id = new.column_id and c.user_id = new.recipient_id;
    if not found then
      raise exception 'Column not found' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.set_task_share_placement_project() from public, anon, authenticated;

create trigger task_share_placements_set_project
  before insert or update of column_id, project_id on public.task_share_placements
  for each row execute function public.set_task_share_placement_project();

-- When a placement goes (recipient declined/removed it, the creator
-- unshared, or the task or account was deleted): drop the share row too,
-- so the creator's list stays accurate, and the recipient's personal tag
-- links on the task.
create or replace function public.cleanup_task_share_placement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.task_shares where id = old.share_id;
  delete from public.task_tags where task_id = old.task_id and user_id = old.recipient_id;
  return null;
end;
$$;

revoke all on function public.cleanup_task_share_placement() from public, anon, authenticated;

create trigger task_share_placements_cleanup
  after delete on public.task_share_placements
  for each row execute function public.cleanup_task_share_placement();

-- ---------------------------------------------------------------------------
-- RLS and privileges for the new tables
-- ---------------------------------------------------------------------------
alter table public.task_shares enable row level security;
alter table public.task_share_placements enable row level security;

create policy "task_shares_select_owner" on public.task_shares
  for select using ((select auth.uid()) = owner_id);
create policy "task_shares_delete_owner" on public.task_shares
  for delete using ((select auth.uid()) = owner_id);

create policy "task_share_placements_select_recipient" on public.task_share_placements
  for select using ((select auth.uid()) = recipient_id);
create policy "task_share_placements_update_recipient" on public.task_share_placements
  for update using ((select auth.uid()) = recipient_id)
  with check ((select auth.uid()) = recipient_id);
create policy "task_share_placements_delete_recipient" on public.task_share_placements
  for delete using ((select auth.uid()) = recipient_id);

-- Rows are only created by share_task() and the claim trigger, and a
-- recipient may only move or archive their placement; column privileges
-- enforce that on top of RLS.
revoke all on public.task_shares from anon, authenticated;
grant select, delete on public.task_shares to authenticated;

revoke all on public.task_share_placements from anon, authenticated;
grant select, delete on public.task_share_placements to authenticated;
grant update (column_id, position, is_archived) on public.task_share_placements to authenticated;

-- ---------------------------------------------------------------------------
-- Access helper
-- ---------------------------------------------------------------------------

-- "May the caller work on this task?": they own it or it's shared with
-- them. SECURITY DEFINER so policies on subtasks/task_tags can ask without
-- going through tasks' own policies (see private.is_own_task).
create or replace function private.can_access_task(p_task_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.tasks t
    where t.id = p_task_id and t.user_id = (select auth.uid())
  ) or exists (
    select 1 from public.task_share_placements p
    where p.task_id = p_task_id and p.recipient_id = (select auth.uid())
  );
$$;

revoke all on function private.can_access_task(uuid) from public;
grant execute on function private.can_access_task(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- tasks
-- ---------------------------------------------------------------------------
create policy "tasks_select_shared" on public.tasks
  for select using (
    id in (
      select p.task_id from public.task_share_placements p
      where p.recipient_id = (select auth.uid())
    )
  );

create policy "tasks_update_shared" on public.tasks
  for update using (
    id in (
      select p.task_id from public.task_share_placements p
      where p.recipient_id = (select auth.uid())
    )
  ) with check (
    id in (
      select p.task_id from public.task_share_placements p
      where p.recipient_id = (select auth.uid())
    )
  );

-- RLS can't say which columns a recipient may change, so this does. It
-- also keeps shared tasks non-recurring. No-op for server jobs (no
-- auth.uid()), such as the nightly auto-archive.
create or replace function public.guard_shared_task_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    return new;
  end if;

  if uid <> old.user_id and (
    new.user_id is distinct from old.user_id
    or new.project_id is distinct from old.project_id
    or new.column_id is distinct from old.column_id
    or new.position is distinct from old.position
    or new.is_archived is distinct from old.is_archived
    or new.note_id is distinct from old.note_id
    or new.recurrence_type is distinct from old.recurrence_type
    or new.recurrence_cron is distinct from old.recurrence_cron
    or new.recurrence_parent_id is distinct from old.recurrence_parent_id
  ) then
    raise exception 'Only the task''s creator can change that' using errcode = '42501';
  end if;

  if new.recurrence_type <> 'none'
     and new.recurrence_type is distinct from old.recurrence_type
     and exists (select 1 from public.task_shares s where s.task_id = new.id) then
    raise exception 'A shared task can''t repeat. Unshare it first.' using errcode = '22023';
  end if;

  return new;
end;
$$;

revoke all on function public.guard_shared_task_update() from public, anon, authenticated;

create trigger tasks_guard_shared_update
  before update on public.tasks
  for each row execute function public.guard_shared_task_update();

-- ---------------------------------------------------------------------------
-- subtasks
-- ---------------------------------------------------------------------------

-- A subtask always belongs to its task's owner, whoever adds it. Named to
-- sort before subtasks_check_note_ownership (triggers fire in name order),
-- so the note check sees the final owner.
create or replace function public.set_subtask_owner()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  select t.user_id into new.user_id from public.tasks t where t.id = new.task_id;
  if not found then
    raise exception 'Task not found' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function public.set_subtask_owner() from public, anon, authenticated;

create trigger subtasks_aa_set_owner
  before insert or update of task_id, user_id on public.subtasks
  for each row execute function public.set_subtask_owner();

drop policy if exists "subtasks_select_own" on public.subtasks;
create policy "subtasks_select_own" on public.subtasks
  for select using (
    (select auth.uid()) = user_id
    or task_id in (
      select p.task_id from public.task_share_placements p
      where p.recipient_id = (select auth.uid())
    )
  );

drop policy if exists "subtasks_insert_own" on public.subtasks;
create policy "subtasks_insert_own" on public.subtasks
  for insert with check (private.can_access_task(task_id));

drop policy if exists "subtasks_update_own" on public.subtasks;
create policy "subtasks_update_own" on public.subtasks
  for update using (private.can_access_task(task_id))
  with check (private.can_access_task(task_id));

drop policy if exists "subtasks_delete_own" on public.subtasks;
create policy "subtasks_delete_own" on public.subtasks
  for delete using (private.can_access_task(task_id));

-- Subtask changes touch their task's updated_at. That gives the realtime
-- feed one table to watch per shared task (its subscription is filtered by
-- task id, which subtask rows don't have), and Postgres delivers task
-- UPDATEs through RLS, unlike DELETEs.
create or replace function public.touch_task_on_subtask_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.tasks set updated_at = now()
  where id = coalesce(new.task_id, old.task_id)
    and exists (select 1 from public.task_shares s where s.task_id = public.tasks.id);
  return null;
end;
$$;

revoke all on function public.touch_task_on_subtask_change() from public, anon, authenticated;

create trigger subtasks_touch_shared_task
  after insert or update or delete on public.subtasks
  for each row execute function public.touch_task_on_subtask_change();

-- ---------------------------------------------------------------------------
-- task_tags: a recipient may tag a shared task with their own tags.
-- ---------------------------------------------------------------------------
drop policy if exists "task_tags_insert_own" on public.task_tags;
create policy "task_tags_insert_own" on public.task_tags
  for insert with check (
    (select auth.uid()) = user_id
    and private.can_access_task(task_id)
    and exists (select 1 from public.tags g where g.id = tag_id and g.user_id = (select auth.uid()))
  );

-- ---------------------------------------------------------------------------
-- share_task
-- ---------------------------------------------------------------------------

-- Per-user log of share attempts, for rate limiting. Not exposed.
create table private.task_share_attempts (
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index task_share_attempts_user_idx on private.task_share_attempts (user_id, created_at);
revoke all on private.task_share_attempts from public, anon, authenticated;

-- Shares p_task_id with p_email. Replies the same way whether or not the
-- email has an account (and is idempotent for an email already on the
-- list). Only a confirmed address gets the task right away; otherwise it
-- waits for that address to be confirmed.
create or replace function public.share_task(p_task_id uuid, p_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_task public.tasks;
  v_share_id uuid;
begin
  if uid is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  if char_length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Enter a valid email address' using errcode = '22023';
  end if;

  -- At most 50 shares an hour per user, serialized so concurrent calls
  -- can't slip past the count. A call that raises rolls its log row back
  -- with everything else, so only calls that went through are counted --
  -- which is what matters: a failed call shares nothing, and the reply is
  -- the same whether or not an account exists, so there's nothing to probe.
  perform pg_advisory_xact_lock(hashtextextended('share_task:' || uid::text, 0));
  delete from private.task_share_attempts
  where user_id = uid and created_at < now() - interval '1 day';
  if (
    select count(*) from private.task_share_attempts
    where user_id = uid and created_at > now() - interval '1 hour'
  ) >= 50 then
    raise exception 'Too many shares in the last hour. Try again later.' using errcode = 'P0001';
  end if;
  insert into private.task_share_attempts (user_id) values (uid);

  select * into v_task from public.tasks
  where id = p_task_id and user_id = uid
  for update;
  if not found then
    raise exception 'Task not found' using errcode = 'P0002';
  end if;

  if v_task.recurrence_type <> 'none' then
    raise exception 'Repeating tasks can''t be shared' using errcode = '22023';
  end if;

  if exists (select 1 from auth.users u where u.id = uid and lower(u.email) = v_email) then
    raise exception 'You can''t share a task with yourself' using errcode = '22023';
  end if;

  if (select count(*) from public.task_shares s where s.task_id = p_task_id) >= 20 then
    raise exception 'A task can be shared with at most 20 people' using errcode = '22023';
  end if;

  insert into public.task_shares (task_id, owner_id, recipient_email)
  values (p_task_id, uid, v_email)
  on conflict (task_id, recipient_email) do nothing
  returning id into v_share_id;

  if v_share_id is null then
    return; -- already shared with this email
  end if;

  insert into public.task_share_placements (share_id, task_id, recipient_id)
  select v_share_id, p_task_id, u.id
  from auth.users u
  where lower(u.email) = v_email
    and u.email_confirmed_at is not null
    and u.id <> uid
  limit 1
  on conflict do nothing;
end;
$$;

revoke all on function public.share_task(uuid, text) from public;
revoke execute on function public.share_task(uuid, text) from anon;
grant execute on function public.share_task(uuid, text) to authenticated;

-- Hands waiting shares to an account once it confirms the address.
create or replace function private.claim_task_shares()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is null or new.email_confirmed_at is null then
    return null;
  end if;
  if tg_op = 'UPDATE'
     and old.email_confirmed_at is not null
     and old.email is not distinct from new.email then
    return null;
  end if;

  insert into public.task_share_placements (share_id, task_id, recipient_id)
  select s.id, s.task_id, new.id
  from public.task_shares s
  where s.recipient_email = lower(new.email)
    and s.owner_id <> new.id
    and not exists (select 1 from public.task_share_placements p where p.share_id = s.id)
  on conflict do nothing;
  return null;
end;
$$;

revoke all on function private.claim_task_shares() from public, anon, authenticated;

create trigger on_auth_user_claim_task_shares
  after insert or update of email, email_confirmed_at on auth.users
  for each row execute function private.claim_task_shares();

-- ---------------------------------------------------------------------------
-- Recipient RPCs
-- ---------------------------------------------------------------------------

-- Moves a shared task from the inbox (or anywhere) to the bottom of one of
-- the caller's columns.
create or replace function public.place_shared_task(p_task_id uuid, p_column_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  next_pos integer;
begin
  if uid is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  if not exists (select 1 from columns c where c.id = p_column_id and c.user_id = uid) then
    raise exception 'Column not found' using errcode = 'P0002';
  end if;

  select coalesce(max(pos) + 1, 0) into next_pos
  from (
    select t.position as pos from tasks t where t.column_id = p_column_id and t.user_id = uid
    union all
    select p.position from task_share_placements p
    where p.column_id = p_column_id and p.recipient_id = uid and p.task_id <> p_task_id
  ) existing;

  update task_share_placements
  set column_id = p_column_id, position = next_pos, is_archived = false
  where task_id = p_task_id and recipient_id = uid;
  if not found then
    raise exception 'Task not found' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.place_shared_task(uuid, uuid) from public;
revoke execute on function public.place_shared_task(uuid, uuid) from anon;
grant execute on function public.place_shared_task(uuid, uuid) to authenticated;

-- Name and email of the people who shared tasks with the caller. Nothing
-- about anyone else.
create or replace function public.list_share_senders()
returns table (user_id uuid, email text, display_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select distinct pr.id, pr.email, pr.display_name
  from public.task_share_placements p
  join public.tasks t on t.id = p.task_id
  join public.profiles pr on pr.id = t.user_id
  where p.recipient_id = (select auth.uid());
$$;

revoke all on function public.list_share_senders() from public;
revoke execute on function public.list_share_senders() from anon;
grant execute on function public.list_share_senders() to authenticated;

-- ---------------------------------------------------------------------------
-- Existing functions that place tasks: also handle placements.
-- ---------------------------------------------------------------------------

-- Board drag-and-drop sends task ids. A shared task's id moves the caller's
-- placement instead (the first UPDATE can't match it: it isn't theirs).
create or replace function public.reorder_tasks(updates jsonb)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if jsonb_typeof(updates) is distinct from 'array' then
    raise exception 'updates must be a jsonb array' using errcode = '22023';
  end if;
  if jsonb_array_length(updates) > 2000 then
    raise exception 'too many task updates: % (max 2000)', jsonb_array_length(updates)
      using errcode = '22023';
  end if;

  update tasks t
  set position = (u->>'position')::int,
      column_id = coalesce((u->>'column_id')::uuid, t.column_id)
  from jsonb_array_elements(updates) as u
  where t.id = (u->>'id')::uuid
    and t.user_id = auth.uid();

  update task_share_placements p
  set position = (u->>'position')::int,
      column_id = coalesce((u->>'column_id')::uuid, p.column_id)
  from jsonb_array_elements(updates) as u
  where p.task_id = (u->>'id')::uuid
    and p.recipient_id = auth.uid();
end;
$$;

revoke all on function public.reorder_tasks(jsonb) from public;
revoke execute on function public.reorder_tasks(jsonb) from anon;
grant execute on function public.reorder_tasks(jsonb) to authenticated;

-- A column holds the user's own tasks and their shared-task placements in
-- one order, so making room shifts both.
create or replace function public.make_room_for_task_position()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if exists (
    select 1 from tasks
    where column_id = new.column_id and position = new.position
  ) or exists (
    select 1 from task_share_placements
    where column_id = new.column_id and position = new.position
  ) then
    update tasks
    set position = position + 1
    where column_id = new.column_id and position >= new.position;
    update task_share_placements
    set position = position + 1
    where column_id = new.column_id and position >= new.position;
  end if;
  return new;
end;
$$;

revoke all on function public.make_room_for_task_position() from public, anon, authenticated;

-- Recipients' auto-archive setting applies to their placements.
create or replace function public.auto_archive_completed_tasks()
returns integer
language plpgsql
set search_path = public
as $$
declare
  archived integer;
  archived_placements integer;
begin
  -- Placements first: archiving the creator's task below bumps its
  -- updated_at, which would otherwise hold recipients' copies back a cycle.
  update task_share_placements s
  set is_archived = true
  from tasks t, profiles p
  where t.id = s.task_id
    and p.id = s.recipient_id
    and p.auto_archive_days is not null
    and s.is_archived = false
    and s.column_id is not null
    and t.completed_at is not null
    and t.completed_at < now() - make_interval(days => p.auto_archive_days)
    and t.updated_at < now() - make_interval(days => p.auto_archive_days)
    and s.updated_at < now() - make_interval(days => p.auto_archive_days);
  get diagnostics archived_placements = row_count;

  update tasks t
  set is_archived = true
  from profiles p
  where p.id = t.user_id
    and p.auto_archive_days is not null
    and t.is_archived = false
    and t.completed_at is not null
    and t.completed_at < now() - make_interval(days => p.auto_archive_days)
    and t.updated_at < now() - make_interval(days => p.auto_archive_days);
  get diagnostics archived = row_count;

  return archived + archived_placements;
end;
$$;

revoke all on function public.auto_archive_completed_tasks() from public, anon, authenticated;

-- Dashboard counts include shared tasks placed on the caller's boards.
create or replace function public.project_task_stats(p_today date)
returns table (
  project_id uuid,
  task_count integer,
  completed_count integer,
  overdue_count integer
)
language sql
stable
security invoker
set search_path = public
as $$
  with board_tasks as (
    select t.project_id, t.completed_at, t.due_date
    from tasks t
    where t.user_id = (select auth.uid())
      and not t.is_archived
    union all
    select s.project_id, t.completed_at, t.due_date
    from task_share_placements s
    join tasks t on t.id = s.task_id
    where s.recipient_id = (select auth.uid())
      and s.project_id is not null
      and not s.is_archived
  )
  select
    b.project_id,
    count(*)::int,
    count(*) filter (where b.completed_at is not null)::int,
    count(*) filter (where b.completed_at is null and b.due_date < p_today)::int
  from board_tasks b
  group by b.project_id;
$$;

revoke all on function public.project_task_stats(date) from public;
revoke execute on function public.project_task_stats(date) from anon;
grant execute on function public.project_task_stats(date) to authenticated;

-- ---------------------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------------------
-- The client subscribes to UPDATEs of the shared tasks it knows about
-- (filtered by id) and to changes in its own placements, so edits show up
-- for everyone without a reload. Realtime applies RLS to these.
do $$
declare
  tbl text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach tbl in array array['tasks', 'task_share_placements'] loop
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = tbl
      ) then
        execute format('alter publication supabase_realtime add table public.%I', tbl);
      end if;
    end loop;
  end if;
end;
$$;
