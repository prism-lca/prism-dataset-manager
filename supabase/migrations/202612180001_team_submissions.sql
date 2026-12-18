-- Team submissions (test feature). Requires 202610100001_dataset_references.sql.
--
-- A simplified, GitHub-style flow for beginners:
--   team               ~ a shared repository
--   My Data dataset    ~ your own working copy
--   submission         ~ a pull request: a frozen copy (snapshot) of one of your
--                        datasets, plus a short message, sent to a team
--   open -> merged / rejected / withdrawn
--
-- This migration covers the base of submitting. Reviewing (merge / reject),
-- team data itself and conflict handling come in later migrations. Nothing
-- here changes the datasets table or its triggers.
--
-- Clients only read these tables. Every write goes through the functions
-- below, which check who is signed in and what they are allowed to do.
begin;

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 100),
  -- Short code a member shares so others can join. Readable only by members.
  join_code text not null unique
    default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table public.team_members (
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  -- Shown to teammates so they know who submitted what (the sign-in email).
  display_name text not null default '',
  joined_at timestamptz not null default now(),
  primary key (team_id, user_id)
);
create index team_members_user_idx on public.team_members(user_id);

create table public.team_submissions (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  submitted_by uuid not null references auth.users(id),
  -- The My Data dataset the snapshot was taken from. Kept as a link only: the
  -- owner may keep editing or even delete it without changing the submission.
  source_dataset_id uuid references public.datasets(id) on delete set null,
  -- Snapshot of the dataset at submission time (like a commit).
  dataset_type text not null check (dataset_type in
    ('model','process','flow','flow_property','unit_group','source','contact')),
  name text not null,
  description text,
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  source_updated_at timestamptz not null,
  message text not null check (length(btrim(message)) between 1 and 500),
  status text not null default 'open'
    check (status in ('open', 'merged', 'rejected', 'withdrawn')),
  created_at timestamptz not null default now(),
  closed_at timestamptz,
  closed_by uuid references auth.users(id),
  check ((status = 'open') = (closed_at is null))
);
create index team_submissions_team_idx
  on public.team_submissions(team_id, created_at desc);
create index team_submissions_submitter_idx
  on public.team_submissions(submitted_by, created_at desc);
-- One waiting submission per dataset per team, like one open pull request per branch.
create unique index team_submissions_one_open_idx
  on public.team_submissions(team_id, source_dataset_id) where status = 'open';

-- Membership check used by row-level security. SECURITY DEFINER avoids the
-- policy on team_members recursing into itself.
create function public.is_team_member(p_team_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.team_members
    where team_id = p_team_id and user_id = (select auth.uid())
  )
$$;

alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.team_submissions enable row level security;
revoke all on public.teams, public.team_members, public.team_submissions
  from public, anon, authenticated;
grant select on public.teams, public.team_members, public.team_submissions
  to authenticated;

create policy "members read their teams" on public.teams
  for select to authenticated using (public.is_team_member(id));
create policy "members read teammates" on public.team_members
  for select to authenticated using (public.is_team_member(team_id));
create policy "members read team submissions" on public.team_submissions
  for select to authenticated using (public.is_team_member(team_id));

create function prism_private.current_email() returns text
language sql stable set search_path = ''
as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'email', '')
$$;

create function public.create_team(p_name text)
returns public.teams
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  team public.teams;
begin
  if actor is null then
    raise exception using errcode = '42501', message = 'Sign in before creating a team.';
  end if;
  if length(btrim(coalesce(p_name, ''))) not between 1 and 100 then
    raise exception using errcode = '22023', message = 'Team name must be 1 to 100 characters.';
  end if;
  insert into public.teams(name, created_by) values (btrim(p_name), actor)
  returning * into team;
  insert into public.team_members(team_id, user_id, role, display_name)
  values (team.id, actor, 'owner', prism_private.current_email());
  return team;
end $$;

create function public.join_team(p_join_code text)
returns public.teams
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  team public.teams;
begin
  if actor is null then
    raise exception using errcode = '42501', message = 'Sign in before joining a team.';
  end if;
  select * into team from public.teams
  where join_code = upper(btrim(coalesce(p_join_code, '')));
  if not found then
    raise exception using errcode = 'P0002', message = 'No team uses that join code.';
  end if;
  insert into public.team_members(team_id, user_id, display_name)
  values (team.id, actor, prism_private.current_email())
  on conflict (team_id, user_id) do nothing;
  return team;
end $$;

-- Takes a snapshot of one of your own My Data datasets and sends it to a team.
create function public.submit_dataset(p_team_id uuid, p_dataset_id uuid, p_message text)
returns public.team_submissions
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  source public.datasets;
  submission public.team_submissions;
begin
  if actor is null then
    raise exception using errcode = '42501', message = 'Sign in before submitting.';
  end if;
  if not public.is_team_member(p_team_id) then
    raise exception using errcode = '42501', message = 'You are not a member of this team.';
  end if;
  if length(btrim(coalesce(p_message, ''))) not between 1 and 500 then
    raise exception using errcode = '22023', message = 'Describe your submission in 1 to 500 characters.';
  end if;
  -- FOR SHARE keeps the dataset from changing while its snapshot is copied.
  select * into source from public.datasets where id = p_dataset_id for share;
  if not found or source.created_by is distinct from actor or source.visibility <> 'private' then
    raise exception using errcode = '42501', message = 'You can only submit datasets from your own My Data.';
  end if;
  begin
    insert into public.team_submissions(team_id, submitted_by, source_dataset_id,
      dataset_type, name, description, payload, source_updated_at, message)
    values (p_team_id, actor, source.id, source.type, source.name,
      source.description, source.payload, source.updated_at, btrim(p_message))
    returning * into submission;
  exception when unique_violation then
    raise exception using errcode = '23505',
      message = 'This dataset is already waiting for review in this team. Withdraw that submission first.';
  end;
  return submission;
end $$;

-- The submitter can take back a submission that is still waiting for review.
create function public.withdraw_submission(p_submission_id uuid)
returns public.team_submissions
language plpgsql security definer set search_path = ''
as $$
declare
  submission public.team_submissions;
begin
  update public.team_submissions
  set status = 'withdrawn', closed_at = now(), closed_by = auth.uid()
  where id = p_submission_id and submitted_by = auth.uid() and status = 'open'
  returning * into submission;
  if not found then
    raise exception using errcode = '42501',
      message = 'Only your own submissions that are still waiting for review can be withdrawn.';
  end if;
  return submission;
end $$;

revoke all on function public.is_team_member(uuid), public.create_team(text),
  public.join_team(text), public.submit_dataset(uuid, uuid, text),
  public.withdraw_submission(uuid), prism_private.current_email()
  from public, anon;
grant execute on function public.is_team_member(uuid), public.create_team(text),
  public.join_team(text), public.submit_dataset(uuid, uuid, text),
  public.withdraw_submission(uuid) to authenticated;

commit;
