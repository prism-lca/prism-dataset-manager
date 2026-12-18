-- Team review: teams, dataset version history, submissions (proposed changes
-- that work like pull requests), mergeability checks, review and merge.
-- Requires every earlier migration. Transactional: any failure leaves the
-- catalog unchanged. Existing datasets are personal (team_id null), so the
-- updated reference rule accepts every relationship the old rule accepted.
begin;

------------------------------------------------------------------------------
-- Teams
------------------------------------------------------------------------------
create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 200),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table public.team_members (
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('admin', 'member')),
  email text,
  added_at timestamptz not null default now(),
  primary key (team_id, user_id)
);
create index team_members_user_idx on public.team_members(user_id);

-- SECURITY DEFINER avoids recursive RLS on team_members. It only answers
-- whether the caller belongs to a team.
create function public.is_team_member(p_team_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.team_members m
    where m.team_id = p_team_id and m.user_id = auth.uid())
$$;
create function public.is_team_admin(p_team_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.team_members m
    where m.team_id = p_team_id and m.user_id = auth.uid() and m.role = 'admin')
$$;
revoke all on function public.is_team_member(uuid), public.is_team_admin(uuid) from public, anon;
grant execute on function public.is_team_member(uuid), public.is_team_admin(uuid) to authenticated;

alter table public.teams enable row level security;
alter table public.team_members enable row level security;
revoke all on public.teams, public.team_members from public, anon, authenticated;
grant select on public.teams, public.team_members to authenticated;
create policy "members read their teams" on public.teams for select to authenticated
  using (public.is_team_member(id));
create policy "members read team membership" on public.team_members for select to authenticated
  using (public.is_team_member(team_id));

create function public.create_team(p_name text)
returns public.teams language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  team public.teams;
begin
  if actor is null then
    raise exception using errcode = '42501', message = 'Sign in before creating a team.';
  end if;
  insert into public.teams(name, created_by) values (btrim(p_name), actor) returning * into team;
  insert into public.team_members(team_id, user_id, role, email)
  select team.id, actor, 'admin', u.email from auth.users u where u.id = actor;
  return team;
end;
$$;

create function public.add_team_member(p_team_id uuid, p_email text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  target uuid;
begin
  if not public.is_team_admin(p_team_id) then
    raise exception using errcode = '42501', message = 'Only team admins can add members.';
  end if;
  select u.id into target from auth.users u where lower(u.email) = lower(btrim(p_email));
  if target is null then
    raise exception using errcode = '22023',
      message = 'No account uses that email. Ask them to sign in once first.';
  end if;
  insert into public.team_members(team_id, user_id, role, email)
  values (p_team_id, target, 'member', lower(btrim(p_email)))
  on conflict (team_id, user_id) do nothing;
end;
$$;

create function public.remove_team_member(p_team_id uuid, p_user_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user_id is distinct from auth.uid() and not public.is_team_admin(p_team_id) then
    raise exception using errcode = '42501', message = 'Only team admins can remove other members.';
  end if;
  if exists (select 1 from public.team_members m where m.team_id = p_team_id
      and m.user_id = p_user_id and m.role = 'admin')
     and (select count(*) from public.team_members m
          where m.team_id = p_team_id and m.role = 'admin') = 1 then
    raise exception using errcode = '22023', message = 'A team needs at least one admin.';
  end if;
  delete from public.team_members where team_id = p_team_id and user_id = p_user_id;
end;
$$;

create function public.set_team_member_role(p_team_id uuid, p_user_id uuid, p_role text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_team_admin(p_team_id) then
    raise exception using errcode = '42501', message = 'Only team admins can change roles.';
  end if;
  if p_role not in ('admin', 'member') then
    raise exception using errcode = '22023', message = 'Role must be admin or member.';
  end if;
  if p_role = 'member' and (select count(*) from public.team_members m
      where m.team_id = p_team_id and m.role = 'admin' and m.user_id <> p_user_id) = 0 then
    raise exception using errcode = '22023', message = 'A team needs at least one admin.';
  end if;
  update public.team_members set role = p_role where team_id = p_team_id and user_id = p_user_id;
end;
$$;

revoke all on function public.create_team(text), public.add_team_member(uuid, text),
  public.remove_team_member(uuid, uuid), public.set_team_member_role(uuid, uuid, text) from public, anon;
grant execute on function public.create_team(text), public.add_team_member(uuid, text),
  public.remove_team_member(uuid, uuid), public.set_team_member_role(uuid, uuid, text) to authenticated;

------------------------------------------------------------------------------
-- Team-owned datasets ("main"). Team datasets are never written directly:
-- every change arrives through a merged submission.
------------------------------------------------------------------------------
alter table public.datasets
  add column team_id uuid references public.teams(id) on delete restrict;
create index datasets_team_idx on public.datasets(team_id) where team_id is not null;

drop policy if exists "read visible datasets" on public.datasets;
drop policy if exists "create owned datasets" on public.datasets;
drop policy if exists "update owned datasets" on public.datasets;
drop policy if exists "delete owned datasets" on public.datasets;
create policy "read visible datasets" on public.datasets for select to anon, authenticated
using (visibility = 'public' or created_by = (select auth.uid())
  or (team_id is not null and public.is_team_member(team_id)));
create policy "create owned datasets" on public.datasets for insert to authenticated
with check (visibility = 'private' and team_id is null and created_by = (select auth.uid()));
create policy "update owned datasets" on public.datasets for update to authenticated
using (visibility = 'private' and team_id is null and created_by = (select auth.uid()))
with check (visibility = 'private' and team_id is null and created_by = (select auth.uid()));
create policy "delete owned datasets" on public.datasets for delete to authenticated
using (visibility = 'private' and team_id is null and created_by = (select auth.uid()));

-- Same as before, plus: team_id is protected provenance, and trusted review
-- functions (which set prism.trusted_write locally) may change it.
create or replace function prism_private.prepare_dataset_write()
returns trigger language plpgsql set search_path = '' as $$
begin
  if TG_OP = 'UPDATE' then
    if new.id is distinct from old.id or new.type is distinct from old.type then
      raise exception using errcode = '22023',
        message = 'Dataset identity and type cannot be changed. Create a new dataset instead.';
    end if;
    if current_setting('role', true) in ('anon', 'authenticated') and
       (new.created_by is distinct from old.created_by
        or new.visibility is distinct from old.visibility
        or new.import_batch_id is distinct from old.import_batch_id
        or new.created_at is distinct from old.created_at
        or new.source_id is distinct from old.source_id
        or new.source_version is distinct from old.source_version
        or new.schema_version is distinct from old.schema_version
        or (new.team_id is distinct from old.team_id
            and coalesce(current_setting('prism.trusted_write', true), '') <> 'on')) then
      raise exception using errcode = '42501', message = 'Dataset ownership and provenance cannot be changed.';
    end if;
  end if;
  if new.import_batch_id is not null and not exists (
    select 1 from public.import_batches b
    where b.id = new.import_batch_id and b.created_by = new.created_by
  ) then
    raise exception using errcode = '42501', message = 'Import batch must belong to the dataset owner.';
  end if;
  new.updated_at := clock_timestamp();
  return new;
end;
$$;

-- A private target is accessible to a personal source of the same owner, or
-- to a source in the same team. Personal and team data do not mix, so team
-- members can always open everything a team dataset depends on.
create function prism_private.reference_accessible(
  s_visibility text, s_owner uuid, s_team uuid,
  t_visibility text, t_owner uuid, t_team uuid
) returns boolean language sql immutable set search_path = '' as $$
  -- coalesce: a NULL team or owner comparison must deny, never pass silently.
  select coalesce(t_visibility = 'public' or (s_visibility = 'private' and (
    (s_team is null and t_team is null and s_owner = t_owner)
    or (s_team is not null and s_team = t_team))), false)
$$;

create or replace function prism_private.validate_dataset_references()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from public.dataset_references r
    join public.datasets s on s.id = r.source_dataset_id
    left join public.datasets t on t.id = r.target_dataset_id
    where (r.source_dataset_id = new.id or r.target_dataset_id = new.id)
      and (t.id is null or t.type <> r.expected_target_type
        or not prism_private.reference_accessible(s.visibility, s.created_by, s.team_id,
                                                  t.visibility, t.created_by, t.team_id))
  ) then
    raise exception using errcode = '23503',
      message = 'A dataset reference is missing, has the wrong type, or is not accessible.';
  end if;
  return null;
end;
$$;

-- Move personal datasets into a team. Move a dataset together with the
-- private datasets it references; the reference check rejects partial moves.
create function public.move_datasets_to_team(p_dataset_ids uuid[], p_team_id uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  moved integer;
begin
  if not public.is_team_member(p_team_id) then
    raise exception using errcode = '42501', message = 'You are not a member of that team.';
  end if;
  perform pg_advisory_xact_lock(1010, 1);
  if exists (select 1 from unnest(p_dataset_ids) i(id)
      left join public.datasets d on d.id = i.id
      where d.id is null or d.created_by is distinct from auth.uid()
        or d.team_id is not null or d.visibility <> 'private') then
    raise exception using errcode = '42501',
      message = 'Only your own personal datasets can be moved into a team.';
  end if;
  perform set_config('prism.trusted_write', 'on', true);
  update public.datasets set team_id = p_team_id where id = any(p_dataset_ids);
  get diagnostics moved = row_count;
  perform set_config('prism.trusted_write', '', true);
  return moved;
end;
$$;
revoke all on function public.move_datasets_to_team(uuid[], uuid) from public, anon;
grant execute on function public.move_datasets_to_team(uuid[], uuid) to authenticated;

------------------------------------------------------------------------------
-- Version history: every content write records a full snapshot.
------------------------------------------------------------------------------
create table public.dataset_versions (
  id uuid primary key default gen_random_uuid(),
  -- No foreign key: versions frozen in a tagged release outlive their dataset.
  -- prune_dataset_versions removes the rest when a dataset is deleted.
  dataset_id uuid not null,
  version_no integer not null check (version_no > 0),
  name text not null,
  description text,
  payload jsonb not null,
  change_kind text not null check (change_kind in
    ('baseline', 'create', 'import', 'edit', 'restore', 'merge')),
  restored_from uuid references public.dataset_versions(id) on delete set null,
  submission_id uuid,
  changed_by uuid,
  created_at timestamptz not null default clock_timestamp(),
  unique (dataset_id, version_no)
);
alter table public.dataset_versions enable row level security;
revoke all on public.dataset_versions from public, anon, authenticated;
grant select on public.dataset_versions to anon, authenticated;
create policy "read versions of visible datasets" on public.dataset_versions
for select to anon, authenticated
using (exists (select 1 from public.datasets d where d.id = dataset_id));

insert into public.dataset_versions
  (dataset_id, version_no, name, description, payload, change_kind, changed_by, created_at)
select id, 1, name, description, payload, 'baseline', created_by, updated_at
from public.datasets;

create function prism_private.record_dataset_version()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  kind text := nullif(current_setting('prism.change_kind', true), '');
begin
  if TG_OP = 'UPDATE' and new.payload is not distinct from old.payload
     and new.name is not distinct from old.name
     and new.description is not distinct from old.description then
    return null;
  end if;
  if kind is null then
    kind := case when TG_OP = 'UPDATE' then 'edit'
                 when new.import_batch_id is not null then 'import' else 'create' end;
  end if;
  -- The statement-level graph lock serializes catalog writes, so max()+1 is safe.
  insert into public.dataset_versions
    (dataset_id, version_no, name, description, payload, change_kind,
     restored_from, submission_id, changed_by)
  select new.id, coalesce(max(v.version_no), 0) + 1, new.name, new.description, new.payload, kind,
    nullif(current_setting('prism.restored_from', true), '')::uuid,
    nullif(current_setting('prism.submission_id', true), '')::uuid,
    auth.uid()
  from public.dataset_versions v where v.dataset_id = new.id;
  return null;
end;
$$;
create trigger datasets_record_version after insert or update on public.datasets
for each row execute function prism_private.record_dataset_version();

-- Restore a personal dataset. The old snapshot becomes a new version; history
-- is never rewritten. Reference checks still apply to the restored content.
-- Team datasets are restored by proposing the old version in a submission.
create function public.restore_dataset_version(
  p_version_id uuid, p_expected_updated_at timestamptz default null
) returns public.datasets language plpgsql security invoker set search_path = '' as $$
declare
  v public.dataset_versions;
  d public.datasets;
begin
  select * into v from public.dataset_versions where id = p_version_id;
  if not found then
    raise exception using errcode = '22023', message = 'That version does not exist or is not visible.';
  end if;
  select * into d from public.datasets where id = v.dataset_id;
  if d.team_id is not null then
    raise exception using errcode = '42501',
      message = 'Team datasets are restored through a submission so the team can review it.';
  end if;
  perform set_config('prism.change_kind', 'restore', true);
  perform set_config('prism.restored_from', v.id::text, true);
  update public.datasets set name = v.name, description = v.description, payload = v.payload
  where id = v.dataset_id
    and (p_expected_updated_at is null or updated_at = p_expected_updated_at)
  returning * into d;
  if not found then
    raise exception using errcode = '40001',
      message = 'This dataset changed or is no longer editable. Reload it before restoring.';
  end if;
  perform set_config('prism.change_kind', '', true);
  perform set_config('prism.restored_from', '', true);
  return d;
end;
$$;
revoke all on function public.restore_dataset_version(uuid, timestamptz) from public, anon;
grant execute on function public.restore_dataset_version(uuid, timestamptz) to authenticated;

------------------------------------------------------------------------------
-- Submissions: proposed changes against a team's datasets.
------------------------------------------------------------------------------
create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 300),
  description text,
  status text not null default 'draft' check (status in ('draft', 'open', 'merged', 'closed')),
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  merged_by uuid references auth.users(id),
  merged_at timestamptz
);
create index submissions_team_status_idx on public.submissions(team_id, status);
alter table public.dataset_versions add constraint dataset_versions_submission_fk
  foreign key (submission_id) references public.submissions(id) on delete set null;

create table public.submission_changes (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.submissions(id) on delete cascade,
  -- No foreign key: a 'create' targets an ID that does not exist yet.
  dataset_id uuid not null,
  dataset_type text not null check (dataset_type in
    ('model','process','flow','flow_property','unit_group','source','contact')),
  action text not null check (action in ('create', 'update', 'delete')),
  base_version_id uuid references public.dataset_versions(id) on delete set null,
  name text,
  description text,
  payload jsonb,
  -- Set by merge_submission: what a deleted dataset held, so a revert can recreate it.
  deleted_snapshot jsonb,
  updated_at timestamptz not null default now(),
  unique (submission_id, dataset_id),
  check (action = 'delete' or (jsonb_typeof(payload) = 'object'
    and length(btrim(coalesce(name, ''))) between 1 and 1000))
);
create index submission_changes_dataset_idx on public.submission_changes(dataset_id);

create table public.submission_reviews (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.submissions(id) on delete cascade,
  reviewer uuid not null default auth.uid() references auth.users(id),
  reviewer_email text,
  verdict text not null check (verdict in ('comment', 'approve', 'request_changes')),
  body text check (length(body) <= 20000),
  dataset_id uuid,
  created_at timestamptz not null default now()
);
create index submission_reviews_submission_idx on public.submission_reviews(submission_id);

alter table public.submissions enable row level security;
alter table public.submission_changes enable row level security;
alter table public.submission_reviews enable row level security;
revoke all on public.submissions, public.submission_changes, public.submission_reviews
  from public, anon, authenticated;
grant select, insert, update on public.submissions to authenticated;
grant select, insert, update, delete on public.submission_changes to authenticated;
grant select, insert on public.submission_reviews to authenticated;

create policy "members read submissions" on public.submissions for select to authenticated
  using (public.is_team_member(team_id));
create policy "members open submissions" on public.submissions for insert to authenticated
  with check (public.is_team_member(team_id) and created_by = (select auth.uid())
    and status = 'draft' and merged_by is null and merged_at is null);
create policy "authors edit or close submissions" on public.submissions for update to authenticated
  using (created_by = (select auth.uid()) and status in ('draft', 'open', 'closed'))
  with check (created_by = (select auth.uid()) and status in ('draft', 'open', 'closed')
    and merged_by is null and merged_at is null and public.is_team_member(team_id));

create policy "members read submission changes" on public.submission_changes
  for select to authenticated
  using (exists (select 1 from public.submissions s where s.id = submission_id));
create policy "authors edit open submission changes" on public.submission_changes
  for all to authenticated
  using (exists (select 1 from public.submissions s where s.id = submission_id
    and s.status in ('draft', 'open') and s.created_by = (select auth.uid())))
  with check (exists (select 1 from public.submissions s where s.id = submission_id
    and s.status in ('draft', 'open') and s.created_by = (select auth.uid())));

create policy "members read reviews" on public.submission_reviews for select to authenticated
  using (exists (select 1 from public.submissions s where s.id = submission_id));
create policy "members review open submissions" on public.submission_reviews
  for insert to authenticated
  with check (reviewer = (select auth.uid()) and exists (select 1 from public.submissions s
    where s.id = submission_id and public.is_team_member(s.team_id)
      and (s.status = 'open' or (s.status = 'draft' and verdict = 'comment'))));

-- A submission becomes 'open' (ready for review) only through submit_submission,
-- which refuses while blocking checks fail. Reopening a closed one makes a draft.
create function prism_private.guard_submission_status()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status = 'open' and old.status <> 'open'
     and coalesce(current_setting('prism.trusted_write', true), '') <> 'on' then
    raise exception using errcode = '42501', message = 'Use Submit for review to open a submission.';
  end if;
  return new;
end;
$$;
create trigger submissions_guard_status before update on public.submissions
for each row execute function prism_private.guard_submission_status();

-- Keep proposed changes coherent with the team catalog when they are saved.
create function prism_private.prepare_submission_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  sub public.submissions;
  d public.datasets;
begin
  -- Only merge_submission records deleted snapshots; clients cannot forge one.
  if coalesce(current_setting('prism.trusted_write', true), '') = 'on' then
    if TG_OP = 'UPDATE' and new.deleted_snapshot is distinct from old.deleted_snapshot then
      return new;
    end if;
  else
    new.deleted_snapshot := case when TG_OP = 'UPDATE' then old.deleted_snapshot end;
  end if;
  -- Deleting a dataset nulls base_version_id through the foreign key. Let
  -- that through untouched; check_submission then reports the deletion.
  if TG_OP = 'UPDATE' and new.base_version_id is null and old.base_version_id is not null
     and new.action = old.action and new.payload is not distinct from old.payload
     and new.name is not distinct from old.name then
    return new;
  end if;
  select * into sub from public.submissions where id = new.submission_id;
  if TG_OP = 'UPDATE' and (new.dataset_id <> old.dataset_id or new.submission_id <> old.submission_id) then
    raise exception using errcode = '22023', message = 'A proposed change cannot move to another dataset.';
  end if;
  select * into d from public.datasets where id = new.dataset_id;
  if new.action = 'create' then
    if found then
      raise exception using errcode = '22023', message = 'A dataset with this ID already exists.';
    end if;
    new.base_version_id := null;
  else
    if not found or d.team_id is distinct from sub.team_id then
      raise exception using errcode = '22023',
        message = 'Only datasets that belong to this team can be changed in its submissions.';
    end if;
    if d.type <> new.dataset_type then
      raise exception using errcode = '22023', message = 'The proposed dataset type does not match.';
    end if;
    if new.base_version_id is null or not exists (select 1 from public.dataset_versions v
        where v.id = new.base_version_id and v.dataset_id = new.dataset_id) then
      raise exception using errcode = '22023', message = 'A proposed change must name the version it started from.';
    end if;
    if new.action = 'delete' then
      new.payload := null; new.name := null; new.description := null;
    end if;
  end if;
  new.updated_at := now();
  update public.submissions set updated_at = now() where id = new.submission_id;
  return new;
end;
$$;
create trigger submission_changes_prepare before insert or update on public.submission_changes
for each row execute function prism_private.prepare_submission_change();

create function prism_private.fill_reviewer_email()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  select u.email into new.reviewer_email from auth.users u where u.id = new.reviewer;
  return new;
end;
$$;
create trigger submission_reviews_fill_email before insert on public.submission_reviews
for each row execute function prism_private.fill_reviewer_email();

------------------------------------------------------------------------------
-- Checks: can this submission merge cleanly into the team's current data?
-- Returns {mergeable, issues:[{severity, code, dataset_id, path, target_id, message}]}.
-- Severity 'error' blocks merging, 'warning' does not, 'info' is context.
------------------------------------------------------------------------------
create function public.check_submission(p_submission_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  sub public.submissions;
  c record;
  r record;
  d public.datasets;
  t public.datasets;
  target_change public.submission_changes;
  latest uuid;
  other_sub text;
  issues jsonb := '[]'::jsonb;
  dependents integer;
begin
  select * into sub from public.submissions where id = p_submission_id;
  if not found or not public.is_team_member(sub.team_id) then
    raise exception using errcode = '42501', message = 'Submission not found.';
  end if;

  if not exists (select 1 from public.submission_changes where submission_id = sub.id) then
    issues := issues || jsonb_build_object('severity', 'warning', 'code', 'empty',
      'message', 'This submission has no changes yet.');
  end if;

  for c in select * from public.submission_changes where submission_id = sub.id order by updated_at loop
    select * into d from public.datasets where id = c.dataset_id;

    -- 1. Is the change still based on what is in main?
    if c.action = 'create' then
      if found then
        issues := issues || jsonb_build_object('severity', 'error', 'code', 'already_exists',
          'dataset_id', c.dataset_id, 'message', format('"%s" already exists in the team data.', c.name));
      end if;
    elsif not found then
      issues := issues || jsonb_build_object('severity', 'error', 'code', 'dataset_missing',
        'dataset_id', c.dataset_id,
        'message', 'This dataset was deleted from the team data after the change was proposed.');
      continue;
    else
      if d.team_id is distinct from sub.team_id then
        issues := issues || jsonb_build_object('severity', 'error', 'code', 'wrong_team',
          'dataset_id', c.dataset_id, 'message', format('"%s" no longer belongs to this team.', d.name));
      end if;
      select v.id into latest from public.dataset_versions v
        where v.dataset_id = c.dataset_id order by v.version_no desc limit 1;
      if c.base_version_id is null or c.base_version_id <> latest then
        issues := issues || jsonb_build_object('severity', 'error', 'code', 'out_of_date',
          'dataset_id', c.dataset_id,
          'message', format('"%s" changed in the team data since this change was started. Update it from main and resolve any conflicts.', d.name));
      end if;
    end if;

    -- 2. Deleting: would anything left behind break?
    if c.action = 'delete' then
      for r in
        select s.id, s.name from public.dataset_references ref
        join public.datasets s on s.id = ref.source_dataset_id
        where ref.target_dataset_id = c.dataset_id and s.id <> c.dataset_id
          and not exists (select 1 from public.submission_changes o
            where o.submission_id = sub.id and o.dataset_id = s.id)
        group by s.id, s.name
      loop
        issues := issues || jsonb_build_object('severity', 'error', 'code', 'breaks_dependent',
          'dataset_id', c.dataset_id, 'target_id', r.id,
          'message', format('Deleting this breaks "%s", which still references it.', r.name));
      end loop;
      continue;
    end if;

    -- 3. Do the proposed references resolve, with the right type and access?
    begin
      for r in select * from prism_private.extract_references(c.payload) loop
        select * into target_change from public.submission_changes o
          where o.submission_id = sub.id and o.dataset_id = r.target_dataset_id;
        if found then
          if target_change.action = 'delete' then
            issues := issues || jsonb_build_object('severity', 'error', 'code', 'reference_deleted',
              'dataset_id', c.dataset_id, 'path', r.reference_path, 'target_id', r.target_dataset_id,
              'message', 'References a dataset this submission deletes.');
          elsif target_change.dataset_type <> r.expected_target_type then
            issues := issues || jsonb_build_object('severity', 'error', 'code', 'reference_wrong_type',
              'dataset_id', c.dataset_id, 'path', r.reference_path, 'target_id', r.target_dataset_id,
              'message', format('Expected a %s but "%s" is a %s.', r.expected_target_type,
                target_change.name, target_change.dataset_type));
          end if;
          continue;
        end if;
        select * into t from public.datasets where id = r.target_dataset_id;
        if not found then
          select format(' It only exists in open submission "%s"; merge that first.', s.title)
            into other_sub from public.submission_changes o
            join public.submissions s on s.id = o.submission_id
            where o.dataset_id = r.target_dataset_id and o.action = 'create'
              and s.status = 'open' and s.team_id = sub.team_id limit 1;
          issues := issues || jsonb_build_object('severity', 'error', 'code', 'reference_missing',
            'dataset_id', c.dataset_id, 'path', r.reference_path, 'target_id', r.target_dataset_id,
            'message', 'References a dataset that does not exist.' || coalesce(other_sub, ''));
        elsif t.type <> r.expected_target_type then
          issues := issues || jsonb_build_object('severity', 'error', 'code', 'reference_wrong_type',
            'dataset_id', c.dataset_id, 'path', r.reference_path, 'target_id', r.target_dataset_id,
            'message', format('Expected a %s but the referenced dataset is a %s.', r.expected_target_type, t.type));
        elsif not prism_private.reference_accessible('private', sub.created_by, sub.team_id,
                                                     t.visibility, t.created_by, t.team_id) then
          issues := issues || jsonb_build_object('severity', 'error', 'code', 'reference_inaccessible',
            'dataset_id', c.dataset_id, 'path', r.reference_path, 'target_id', r.target_dataset_id,
            'message', 'References a private dataset outside this team. Move it into the team or use public data.');
        end if;
      end loop;
    exception when sqlstate '22023' then
      issues := issues || jsonb_build_object('severity', 'error', 'code', 'invalid_reference',
        'dataset_id', c.dataset_id, 'message', sqlerrm);
    end;

    -- 4. Impact: which team datasets depend on this one?
    if c.action = 'update' then
      select count(distinct ref.source_dataset_id) into dependents
      from public.dataset_references ref where ref.target_dataset_id = c.dataset_id
        and ref.source_dataset_id <> c.dataset_id;
      if dependents > 0 then
        issues := issues || jsonb_build_object('severity', 'info', 'code', 'impact',
          'dataset_id', c.dataset_id,
          'message', format('%s other dataset(s) reference this one and will see the change.', dependents));
      end if;
    end if;
  end loop;

  return jsonb_build_object(
    'mergeable', not exists (select 1 from jsonb_array_elements(issues) i where i ->> 'severity' = 'error'),
    'issues', issues,
    'checked_at', now());
end;
$$;
revoke all on function public.check_submission(uuid) from public, anon;
grant execute on function public.check_submission(uuid) to authenticated;

-- Review state, like GitHub with code owners and stale-approval dismissal:
-- - counts each reviewer's latest verdict, never the author's own;
-- - an approval older than the latest edit to the changes no longer counts;
-- - every updated or deleted dataset needs an approval from its owner
--   (created_by) or a team admin, other than the author.
create function public.submission_review_state(p_submission_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  sub public.submissions;
  last_change timestamptz;
  result jsonb;
begin
  select * into sub from public.submissions where id = p_submission_id;
  if not found or not public.is_team_member(sub.team_id) then
    raise exception using errcode = '42501', message = 'Submission not found.';
  end if;
  select max(updated_at) into last_change from public.submission_changes where submission_id = sub.id;
  with latest as (
    select distinct on (r.reviewer) r.reviewer, r.verdict, r.created_at
    from public.submission_reviews r
    where r.submission_id = sub.id and r.verdict <> 'comment' and r.reviewer <> sub.created_by
    order by r.reviewer, r.created_at desc
  ), valid as (
    select reviewer from latest
    where verdict = 'approve' and (last_change is null or created_at >= last_change)
  ), needs as (
    select c.dataset_id, d.name, d.created_by owner
    from public.submission_changes c join public.datasets d on d.id = c.dataset_id
    where c.submission_id = sub.id and c.action in ('update', 'delete')
  )
  select jsonb_build_object(
    'approvals', (select count(*) from valid),
    'stale_approvals', (select count(*) from latest where verdict = 'approve')
                       - (select count(*) from valid),
    'changes_requested', (select count(*) from latest where verdict = 'request_changes'),
    'missing_signoff', coalesce((select jsonb_agg(jsonb_build_object(
        'dataset_id', n.dataset_id, 'name', n.name, 'owner', n.owner,
        'owner_email', (select u.email from auth.users u where u.id = n.owner)))
      from needs n where not exists (
        select 1 from valid v where v.reviewer = n.owner
          or exists (select 1 from public.team_members m where m.team_id = sub.team_id
                     and m.user_id = v.reviewer and m.role = 'admin'))), '[]'::jsonb))
  into result;
  return result;
end;
$$;
revoke all on function public.submission_review_state(uuid) from public, anon;
grant execute on function public.submission_review_state(uuid) to authenticated;

create function public.submit_submission(p_submission_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  sub public.submissions;
  result jsonb;
  first_error text;
begin
  select * into sub from public.submissions where id = p_submission_id for update;
  if not found or sub.created_by is distinct from auth.uid() then
    raise exception using errcode = '42501', message = 'Only the author can submit this for review.';
  end if;
  if sub.status <> 'draft' then
    raise exception using errcode = '22023', message = 'Only drafts can be submitted.';
  end if;
  if not exists (select 1 from public.submission_changes where submission_id = sub.id) then
    raise exception using errcode = '22023', message = 'Add at least one change before submitting.';
  end if;
  result := public.check_submission(sub.id);
  if not (result ->> 'mergeable')::boolean then
    select i ->> 'message' into first_error from jsonb_array_elements(result -> 'issues') i
      where i ->> 'severity' = 'error' limit 1;
    raise exception using errcode = '23503', message = 'Fix blocking checks before submitting: ' || first_error;
  end if;
  perform set_config('prism.trusted_write', 'on', true);
  update public.submissions set status = 'open', updated_at = now() where id = sub.id;
  perform set_config('prism.trusted_write', '', true);
  return result;
end;
$$;
revoke all on function public.submit_submission(uuid) from public, anon;
grant execute on function public.submit_submission(uuid) to authenticated;

------------------------------------------------------------------------------
-- Merge: apply an approved, clean submission atomically.
------------------------------------------------------------------------------
create function public.merge_submission(p_submission_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  sub public.submissions;
  result jsonb;
  review jsonb;
  first_error text;
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'Sign in before merging.';
  end if;
  perform pg_advisory_xact_lock(1010, 1);
  select * into sub from public.submissions where id = p_submission_id for update;
  if not found or not public.is_team_member(sub.team_id) then
    raise exception using errcode = '42501', message = 'Submission not found.';
  end if;
  if sub.status <> 'open' then
    raise exception using errcode = '22023', message = 'Only open submissions can be merged.';
  end if;
  review := public.submission_review_state(sub.id);
  if (review ->> 'approvals')::int < 1 or (review ->> 'changes_requested')::int > 0 then
    raise exception using errcode = '42501',
      message = 'Merging needs a current approval from a teammate and no outstanding change requests.';
  end if;
  if jsonb_array_length(review -> 'missing_signoff') > 0 then
    raise exception using errcode = '42501', message = format(
      'Merging needs sign-off from the owner of "%s" or a team admin.',
      review -> 'missing_signoff' -> 0 ->> 'name');
  end if;
  result := public.check_submission(sub.id);
  if not (result ->> 'mergeable')::boolean then
    select i ->> 'message' into first_error from jsonb_array_elements(result -> 'issues') i
      where i ->> 'severity' = 'error' limit 1;
    raise exception using errcode = '23503', message = 'Checks are failing: ' || first_error;
  end if;

  perform set_config('prism.trusted_write', 'on', true);
  perform set_config('prism.change_kind', 'merge', true);
  perform set_config('prism.submission_id', sub.id::text, true);

  insert into public.datasets (id, type, name, description, payload, created_by, visibility, team_id)
  select c.dataset_id, c.dataset_type, btrim(c.name), nullif(c.description, ''), c.payload,
    sub.created_by, 'private', sub.team_id
  from public.submission_changes c where c.submission_id = sub.id and c.action = 'create';

  update public.datasets d set name = btrim(c.name), description = nullif(c.description, ''), payload = c.payload
  from public.submission_changes c
  where c.submission_id = sub.id and c.action = 'update' and d.id = c.dataset_id;

  update public.submission_changes c set deleted_snapshot = jsonb_build_object(
    'name', d.name, 'description', d.description, 'payload', d.payload)
  from public.datasets d
  where c.submission_id = sub.id and c.action = 'delete' and d.id = c.dataset_id;

  delete from public.datasets d using public.submission_changes c
  where c.submission_id = sub.id and c.action = 'delete' and d.id = c.dataset_id;

  update public.submissions set status = 'merged', merged_by = auth.uid(),
    merged_at = now(), updated_at = now() where id = sub.id;

  perform set_config('prism.trusted_write', '', true);
  perform set_config('prism.change_kind', '', true);
  perform set_config('prism.submission_id', '', true);
  return jsonb_build_object('merged', true, 'submission_id', sub.id);
end;
$$;
revoke all on function public.merge_submission(uuid) from public, anon;
grant execute on function public.merge_submission(uuid) to authenticated;

------------------------------------------------------------------------------
-- Tagged releases: a named, frozen set of the exact versions of every team
-- dataset at one moment, for export and citation. Admins create them; they
-- are never edited or deleted, so a citation always resolves to the same data.
------------------------------------------------------------------------------
create table public.releases (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete restrict,
  tag text not null check (tag ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$'),
  name text not null check (length(btrim(name)) between 1 and 300),
  description text check (length(description) <= 20000),
  dataset_count integer not null,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique (team_id, tag)
);
create table public.release_items (
  release_id uuid not null references public.releases(id) on delete restrict,
  dataset_id uuid not null,
  version_id uuid not null references public.dataset_versions(id) on delete restrict,
  dataset_type text not null,
  name text not null,
  primary key (release_id, dataset_id)
);
create index release_items_version_idx on public.release_items(version_id);

alter table public.releases enable row level security;
alter table public.release_items enable row level security;
revoke all on public.releases, public.release_items from public, anon, authenticated;
grant select on public.releases, public.release_items to authenticated;
create policy "members read releases" on public.releases for select to authenticated
  using (public.is_team_member(team_id));
create policy "members read release items" on public.release_items for select to authenticated
  using (exists (select 1 from public.releases r where r.id = release_id));
-- Frozen versions stay readable to the team after their dataset changes or is deleted.
create policy "members read released versions" on public.dataset_versions for select to authenticated
  using (exists (select 1 from public.release_items i join public.releases r on r.id = i.release_id
    where i.version_id = dataset_versions.id and public.is_team_member(r.team_id)));

create function public.create_release(p_team_id uuid, p_tag text, p_name text, p_description text default null)
returns public.releases language plpgsql security definer set search_path = '' as $$
declare
  rel public.releases;
begin
  if not public.is_team_admin(p_team_id) then
    raise exception using errcode = '42501', message = 'Only team admins can create releases.';
  end if;
  -- The graph lock makes the snapshot consistent with concurrent merges.
  perform pg_advisory_xact_lock(1010, 1);
  if not exists (select 1 from public.datasets where team_id = p_team_id) then
    raise exception using errcode = '22023', message = 'The team has no datasets to release.';
  end if;
  if exists (select 1 from public.releases where team_id = p_team_id and tag = btrim(p_tag)) then
    raise exception using errcode = '23505', message = 'This team already has a release with that tag.';
  end if;
  insert into public.releases(team_id, tag, name, description, dataset_count, created_by)
  values (p_team_id, btrim(p_tag), btrim(p_name), nullif(btrim(p_description), ''),
    (select count(*) from public.datasets where team_id = p_team_id), auth.uid())
  returning * into rel;
  insert into public.release_items(release_id, dataset_id, version_id, dataset_type, name)
  select rel.id, d.id, v.id, d.type, d.name
  from public.datasets d
  cross join lateral (select id from public.dataset_versions
    where dataset_id = d.id order by version_no desc limit 1) v
  where d.team_id = p_team_id;
  return rel;
end;
$$;
revoke all on function public.create_release(uuid, text, text, text) from public, anon;
grant execute on function public.create_release(uuid, text, text, text) to authenticated;

-- When a dataset is deleted, drop its history unless a release froze it.
create function prism_private.prune_dataset_versions()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.dataset_versions v where v.dataset_id = old.id
    and not exists (select 1 from public.release_items i where i.version_id = v.id);
  return null;
end;
$$;
create trigger datasets_prune_versions after delete on public.datasets
for each row execute function prism_private.prune_dataset_versions();

revoke all on all functions in schema prism_private from public, anon, authenticated;

commit;
