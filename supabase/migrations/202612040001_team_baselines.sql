-- Teams with a shared, owner-approved dataset baseline and immutable version
-- history. Requires every earlier migration. Additive and transactional.
--
-- Model:
--   * A team has one owner and any number of members.
--   * Datasets in a team's baseline have visibility = 'team' and a team_id.
--     Members can read them; nobody edits them directly.
--   * Members submit change requests (add one of their private datasets to the
--     baseline, or propose new content for a baseline dataset).
--   * Only the team owner approves. Each approval stores a numbered, immutable
--     row in dataset_versions, so any accepted state can be restored later.
begin;

-- ---------------------------------------------------------------- tables
create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 200),
  description text check (length(description) <= 2000),
  owner_id uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table public.team_members (
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null references auth.users(id),
  role text not null check (role in ('owner', 'member')),
  added_at timestamptz not null default now(),
  primary key (team_id, user_id)
);
create index team_members_user_idx on public.team_members(user_id);
create unique index team_members_one_owner on public.team_members(team_id)
  where role = 'owner';

alter table public.datasets
  add column team_id uuid references public.teams(id),
  add column team_version integer check (team_version > 0);
alter table public.datasets drop constraint if exists datasets_visibility_check;
alter table public.datasets add constraint datasets_visibility_check
  check (visibility in ('public', 'private', 'team'));
alter table public.datasets add constraint datasets_team_scope_check
  check ((visibility = 'team') = (team_id is not null)
     and (visibility = 'team') = (team_version is not null));
create index datasets_team_idx on public.datasets(team_id) where team_id is not null;

-- Accepted states only. Rows are never updated or deleted, and a baseline
-- dataset cannot be deleted while it has history.
create table public.dataset_versions (
  id uuid primary key default gen_random_uuid(),
  dataset_id uuid not null references public.datasets(id) on delete restrict,
  team_id uuid not null references public.teams(id),
  version integer not null check (version > 0),
  name text not null,
  description text,
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  change_request_id uuid,
  restored_from_version integer,
  submitted_by uuid references auth.users(id),
  approved_by uuid not null references auth.users(id),
  note text,
  created_at timestamptz not null default now(),
  unique (dataset_id, version)
);

create table public.dataset_change_requests (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  dataset_id uuid not null references public.datasets(id) on delete cascade,
  kind text not null check (kind in ('add', 'edit')),
  base_version integer,
  name text,
  description text,
  payload jsonb,
  message text check (length(message) <= 2000),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  submitted_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  review_note text check (length(review_note) <= 2000),
  resulting_version integer,
  check (kind = 'add' or (base_version is not null and name is not null
    and jsonb_typeof(payload) = 'object'))
);
create index dataset_change_requests_team_idx
  on public.dataset_change_requests(team_id, status);
create index dataset_change_requests_dataset_idx
  on public.dataset_change_requests(dataset_id);
create unique index dataset_change_requests_one_pending_add
  on public.dataset_change_requests(dataset_id) where kind = 'add' and status = 'pending';
alter table public.dataset_versions add constraint dataset_versions_request_fk
  foreign key (change_request_id) references public.dataset_change_requests(id);

-- ---------------------------------------------------------------- helpers
-- SECURITY DEFINER avoids recursive RLS on team_members. Each answers only
-- about the caller's own membership.
create function public.is_team_member(p_team_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.team_members
    where team_id = p_team_id and user_id = auth.uid())
$$;
create function public.is_team_owner(p_team_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.teams
    where id = p_team_id and owner_id = auth.uid())
$$;
revoke all on function public.is_team_member(uuid), public.is_team_owner(uuid) from public;
-- anon needs execute because the dataset read policy calls it; it returns false.
grant execute on function public.is_team_member(uuid), public.is_team_owner(uuid) to anon, authenticated;

-- ---------------------------------------------------------------- access
alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.dataset_versions enable row level security;
alter table public.dataset_change_requests enable row level security;
revoke all on public.teams, public.team_members, public.dataset_versions,
  public.dataset_change_requests from public, anon, authenticated;
-- All writes go through the RPCs below.
grant select on public.teams, public.team_members, public.dataset_versions,
  public.dataset_change_requests to authenticated;

create policy "members read their teams" on public.teams for select to authenticated
using (public.is_team_member(id));
create policy "members read team membership" on public.team_members for select to authenticated
using (public.is_team_member(team_id));
create policy "members read version history" on public.dataset_versions for select to authenticated
using (public.is_team_member(team_id));
create policy "members read change requests" on public.dataset_change_requests for select to authenticated
using (public.is_team_member(team_id));

drop policy if exists "read visible datasets" on public.datasets;
create policy "read visible datasets" on public.datasets for select to anon, authenticated
using (visibility = 'public' or created_by = (select auth.uid())
  or (visibility = 'team' and public.is_team_member(team_id)));
-- Existing insert/update/delete policies stay limited to private rows, so the
-- shared baseline can change only through owner approval.

-- Direct clients may not move datasets between scopes. Trusted RPCs run as the
-- function owner, so check the effective user rather than the session role.
create or replace function prism_private.prepare_dataset_write()
returns trigger language plpgsql set search_path = '' as $$
begin
  if TG_OP = 'UPDATE' then
    if new.id is distinct from old.id or new.type is distinct from old.type then
      raise exception using errcode = '22023',
        message = 'Dataset identity and type cannot be changed. Create a new dataset instead.';
    end if;
    if current_user in ('anon', 'authenticated') and
       (new.created_by is distinct from old.created_by
        or new.visibility is distinct from old.visibility
        or new.import_batch_id is distinct from old.import_batch_id
        or new.created_at is distinct from old.created_at
        or new.source_id is distinct from old.source_id
        or new.source_version is distinct from old.source_version
        or new.schema_version is distinct from old.schema_version
        or new.team_id is distinct from old.team_id
        or new.team_version is distinct from old.team_version) then
      raise exception using errcode = '42501', message = 'Dataset ownership and provenance cannot be changed.';
    end if;
  elsif current_user in ('anon', 'authenticated')
        and (new.team_id is not null or new.team_version is not null) then
    raise exception using errcode = '42501', message = 'Datasets join a team baseline only through owner approval.';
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

-- Reference rule:
--   public target  -> always allowed
--   private target -> only from a private dataset with the same owner
--   team target    -> from the same team's baseline, or from a private dataset
--                     whose owner belongs to that team
create or replace function prism_private.invalid_reference(
  s public.datasets, t public.datasets, expected text
) returns boolean language sql stable security definer set search_path = '' as $$
  select t.id is null or t.type <> expected
    or (t.visibility = 'private' and
        (s.visibility <> 'private' or s.created_by is distinct from t.created_by))
    or (t.visibility = 'team' and not (
        (s.visibility = 'team' and s.team_id = t.team_id)
        or (s.visibility = 'private' and exists (select 1 from public.team_members m
            where m.team_id = t.team_id and m.user_id = s.created_by))))
$$;

create or replace function prism_private.validate_dataset_references()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from public.dataset_references r
    join public.datasets s on s.id = r.source_dataset_id
    left join public.datasets t on t.id = r.target_dataset_id
    where (r.source_dataset_id = new.id or r.target_dataset_id = new.id)
      and prism_private.invalid_reference(s, t, r.expected_target_type)
  ) then
    raise exception using errcode = '23503',
      message = 'A dataset reference is missing, has the wrong type, or is not accessible.';
  end if;
  return null;
end;
$$;

-- ---------------------------------------------------------------- RPCs
create function public.create_team(p_name text, p_description text default null)
returns public.teams language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  team public.teams;
begin
  if actor is null then
    raise exception using errcode = '42501', message = 'Sign in before creating a team.';
  end if;
  insert into public.teams(name, description, owner_id)
  values (btrim(p_name), nullif(btrim(p_description), ''), actor) returning * into team;
  insert into public.team_members(team_id, user_id, role) values (team.id, actor, 'owner');
  return team;
end;
$$;

create function public.add_team_member(p_team_id uuid, p_email text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  member uuid;
begin
  if not public.is_team_owner(p_team_id) then
    raise exception using errcode = '42501', message = 'Only the team owner can add members.';
  end if;
  select id into member from auth.users where lower(email) = lower(btrim(p_email));
  if member is null then
    raise exception using errcode = 'P0002',
      message = 'No account uses that email. Ask them to sign in once first.';
  end if;
  insert into public.team_members(team_id, user_id, role)
  values (p_team_id, member, 'member') on conflict do nothing;
  return member;
end;
$$;

create function public.remove_team_member(p_team_id uuid, p_user_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_team_owner(p_team_id) and p_user_id is distinct from auth.uid() then
    raise exception using errcode = '42501', message = 'Only the team owner can remove other members.';
  end if;
  if exists (select 1 from public.teams where id = p_team_id and owner_id = p_user_id) then
    raise exception using errcode = '22023', message = 'The team owner cannot be removed.';
  end if;
  perform pg_advisory_xact_lock(1010, 1);
  if exists (
    select 1 from public.dataset_references r
    join public.datasets s on s.id = r.source_dataset_id
    join public.datasets t on t.id = r.target_dataset_id
    where t.team_id = p_team_id and s.visibility = 'private' and s.created_by = p_user_id
  ) then
    raise exception using errcode = '23503',
      message = 'This member has private datasets that reference the team baseline. Remove those references first.';
  end if;
  update public.dataset_change_requests set status = 'withdrawn'
  where team_id = p_team_id and submitted_by = p_user_id and status = 'pending';
  delete from public.team_members where team_id = p_team_id and user_id = p_user_id;
end;
$$;

-- Emails are visible only to fellow members of the same team.
create function public.list_team_members(p_team_id uuid)
returns table(user_id uuid, email text, role text, added_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_team_member(p_team_id) then
    raise exception using errcode = '42501', message = 'You are not a member of this team.';
  end if;
  return query select m.user_id, u.email::text, m.role, m.added_at
    from public.team_members m join auth.users u on u.id = m.user_id
    where m.team_id = p_team_id order by m.role = 'owner' desc, m.added_at;
end;
$$;

create function public.submit_dataset_change(
  p_team_id uuid, p_dataset_id uuid, p_kind text,
  p_base_version integer default null, p_name text default null,
  p_description text default null, p_payload jsonb default null,
  p_message text default null
) returns public.dataset_change_requests
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  ds public.datasets;
  request public.dataset_change_requests;
begin
  if actor is null or not public.is_team_member(p_team_id) then
    raise exception using errcode = '42501', message = 'Only team members can propose changes.';
  end if;
  select * into ds from public.datasets where id = p_dataset_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'Dataset not found.';
  end if;
  if p_kind = 'add' then
    if ds.visibility <> 'private' or ds.created_by is distinct from actor then
      raise exception using errcode = '42501',
        message = 'Only your own private datasets can be proposed for the team baseline.';
    end if;
    insert into public.dataset_change_requests(team_id, dataset_id, kind, message, submitted_by)
    values (p_team_id, p_dataset_id, 'add', nullif(btrim(p_message), ''), actor)
    returning * into request;
  elsif p_kind = 'edit' then
    if ds.team_id is distinct from p_team_id then
      raise exception using errcode = '22023', message = 'This dataset is not in the team baseline.';
    end if;
    if p_base_version is distinct from ds.team_version then
      raise exception using errcode = '40001',
        message = 'The baseline changed since you opened it. Reload and reapply your edits.';
    end if;
    if jsonb_typeof(p_payload) is distinct from 'object'
       or length(btrim(coalesce(p_name, ''))) not between 1 and 1000 then
      raise exception using errcode = '22023', message = 'A proposed edit needs a name and an object payload.';
    end if;
    -- Reject malformed references now rather than at approval time.
    perform prism_private.extract_references(p_payload);
    insert into public.dataset_change_requests(team_id, dataset_id, kind, base_version,
      name, description, payload, message, submitted_by)
    values (p_team_id, p_dataset_id, 'edit', p_base_version, btrim(p_name),
      nullif(p_description, ''), p_payload, nullif(btrim(p_message), ''), actor)
    returning * into request;
  else
    raise exception using errcode = '22023', message = 'Change kind must be add or edit.';
  end if;
  return request;
end;
$$;

create function public.withdraw_dataset_change(p_request_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.dataset_change_requests set status = 'withdrawn'
  where id = p_request_id and submitted_by = auth.uid() and status = 'pending';
  if not found then
    raise exception using errcode = '22023', message = 'Only your own pending requests can be withdrawn.';
  end if;
end;
$$;

create function public.review_dataset_change(
  p_request_id uuid, p_approve boolean, p_note text default null
) returns public.dataset_change_requests
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  request public.dataset_change_requests;
  ds public.datasets;
  next_version integer;
begin
  -- Take the graph lock before row locks, matching every other dataset writer.
  perform pg_advisory_xact_lock(1010, 1);
  select * into request from public.dataset_change_requests where id = p_request_id for update;
  if not found or not public.is_team_owner(request.team_id) then
    raise exception using errcode = '42501', message = 'Only the team owner can review this request.';
  end if;
  if request.status <> 'pending' then
    raise exception using errcode = '22023', message = 'This request has already been reviewed or withdrawn.';
  end if;

  if not p_approve then
    update public.dataset_change_requests set status = 'rejected', reviewed_by = actor,
      reviewed_at = now(), review_note = nullif(btrim(p_note), '')
    where id = p_request_id returning * into request;
    return request;
  end if;

  select * into ds from public.datasets where id = request.dataset_id for update;
  if request.kind = 'add' then
    if ds.visibility <> 'private' or ds.created_by is distinct from request.submitted_by then
      raise exception using errcode = '22023', message = 'This dataset can no longer be added to the baseline.';
    end if;
    if not exists (select 1 from public.team_members
                   where team_id = request.team_id and user_id = request.submitted_by) then
      raise exception using errcode = '22023', message = 'The submitter is no longer a team member.';
    end if;
    next_version := 1;
    update public.datasets set visibility = 'team', team_id = request.team_id,
      team_version = next_version where id = ds.id returning * into ds;
  else
    if ds.team_id is distinct from request.team_id then
      raise exception using errcode = '22023', message = 'This dataset is not in the team baseline.';
    end if;
    if request.base_version is distinct from ds.team_version then
      raise exception using errcode = '40001',
        message = 'The baseline changed after this proposal was made. Ask the contributor to resubmit against the current version.';
    end if;
    next_version := ds.team_version + 1;
    update public.datasets set name = request.name, description = request.description,
      payload = request.payload, team_version = next_version
    where id = ds.id returning * into ds;
  end if;

  insert into public.dataset_versions(dataset_id, team_id, version, name, description,
    payload, change_request_id, submitted_by, approved_by, note)
  values (ds.id, request.team_id, next_version, ds.name, ds.description, ds.payload,
    request.id, request.submitted_by, actor, nullif(btrim(p_note), ''));
  update public.dataset_change_requests set status = 'approved', reviewed_by = actor,
    reviewed_at = now(), review_note = nullif(btrim(p_note), ''), resulting_version = next_version
  where id = p_request_id returning * into request;
  -- Surface reference errors here instead of at commit.
  set constraints all immediate;
  return request;
end;
$$;

-- Restoring never deletes history: the old content becomes a new version.
create function public.restore_dataset_version(
  p_dataset_id uuid, p_version integer, p_note text default null
) returns public.dataset_versions
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  ds public.datasets;
  old public.dataset_versions;
  restored public.dataset_versions;
begin
  perform pg_advisory_xact_lock(1010, 1);
  select * into ds from public.datasets where id = p_dataset_id for update;
  if not found or ds.visibility <> 'team' or not public.is_team_owner(ds.team_id) then
    raise exception using errcode = '42501', message = 'Only the team owner can restore a baseline version.';
  end if;
  select * into old from public.dataset_versions where dataset_id = p_dataset_id and version = p_version;
  if not found then
    raise exception using errcode = 'P0002', message = 'That version does not exist.';
  end if;
  update public.datasets set name = old.name, description = old.description,
    payload = old.payload, team_version = ds.team_version + 1
  where id = ds.id returning * into ds;
  insert into public.dataset_versions(dataset_id, team_id, version, name, description,
    payload, restored_from_version, submitted_by, approved_by, note)
  values (ds.id, ds.team_id, ds.team_version, ds.name, ds.description, ds.payload,
    p_version, actor, actor, coalesce(nullif(btrim(p_note), ''), format('Restored version %s', p_version)))
  returning * into restored;
  set constraints all immediate;
  return restored;
end;
$$;

revoke all on function
  public.create_team(text, text),
  public.add_team_member(uuid, text),
  public.remove_team_member(uuid, uuid),
  public.list_team_members(uuid),
  public.submit_dataset_change(uuid, uuid, text, integer, text, text, jsonb, text),
  public.withdraw_dataset_change(uuid),
  public.review_dataset_change(uuid, boolean, text),
  public.restore_dataset_version(uuid, integer, text)
from public, anon;
grant execute on function
  public.create_team(text, text),
  public.add_team_member(uuid, text),
  public.remove_team_member(uuid, uuid),
  public.list_team_members(uuid),
  public.submit_dataset_change(uuid, uuid, text, integer, text, text, jsonb, text),
  public.withdraw_dataset_change(uuid),
  public.review_dataset_change(uuid, boolean, text),
  public.restore_dataset_version(uuid, integer, text)
to authenticated;
revoke all on all functions in schema prism_private from public, anon, authenticated;

commit;
