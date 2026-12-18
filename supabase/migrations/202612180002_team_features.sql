-- Team features: teams with Owner/Admin/Member roles, email invitations that
-- the invitee accepts or declines, a team catalog of shared dataset snapshots,
-- submissions that Owners/Admins review, and an automatic activity log.
--
-- Requires 202610100001_dataset_references.sql (prism_private schema and
-- dataset_dependencies). Personal datasets are never moved or modified:
-- approving a submission copies a snapshot into team_datasets, so the
-- existing ownership and reference rules stay unchanged.
-- Transactional: any failure leaves the database unchanged.
begin;

------------------------------------------------------------------------------
-- Tables
------------------------------------------------------------------------------
create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 200),
  description text not null default '' check (length(description) <= 2000),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.team_members (
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  email text,
  joined_at timestamptz not null default now(),
  primary key (team_id, user_id)
);
create index team_members_user_idx on public.team_members(user_id);
-- Exactly one Owner per team (the "at least one" part is enforced by the functions).
create unique index team_members_one_owner on public.team_members(team_id) where role = 'owner';

create table public.team_invitations (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  email text not null check (email = lower(btrim(email)) and email like '%_@_%'),
  role text not null default 'member' check (role in ('admin', 'member')),
  invited_by uuid not null references auth.users(id),
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  created_at timestamptz not null default now(),
  responded_at timestamptz
);
create unique index team_invitations_one_pending
  on public.team_invitations(team_id, email) where status = 'pending';
create index team_invitations_email_idx on public.team_invitations(email) where status = 'pending';

-- Shared, read-only snapshots. source_dataset_id remembers which personal
-- dataset the snapshot came from (no foreign key: the original may be deleted).
create table public.team_datasets (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  source_dataset_id uuid not null,
  type text not null check (type in
    ('model','process','flow','flow_property','unit_group','source','contact')),
  name text not null,
  description text,
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  contributed_by uuid references auth.users(id) on delete set null,
  approved_by uuid references auth.users(id) on delete set null,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (team_id, source_dataset_id)
);
create index team_datasets_team_type_idx on public.team_datasets(team_id, type);

create table public.team_submissions (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  dataset_id uuid not null,
  type text not null,
  name text not null,
  note text not null default '' check (length(note) <= 2000),
  submitted_by uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  reviewed_by uuid references auth.users(id) on delete set null,
  review_note text not null default '' check (length(review_note) <= 2000),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create unique index team_submissions_one_pending
  on public.team_submissions(team_id, dataset_id) where status = 'pending';

create table public.team_submission_items (
  submission_id uuid not null references public.team_submissions(id) on delete cascade,
  dataset_id uuid not null,
  is_root boolean not null default false,
  type text not null,
  name text not null,
  description text,
  payload jsonb not null,
  primary key (submission_id, dataset_id)
);

create table public.team_activity (
  id bigint generated always as identity primary key,
  team_id uuid not null references public.teams(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  actor_email text,
  action text not null,
  summary text not null,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index team_activity_team_idx on public.team_activity(team_id, created_at desc, id desc);

------------------------------------------------------------------------------
-- Role helpers. SECURITY DEFINER avoids recursive RLS on team_members; each
-- only answers a question about the caller.
------------------------------------------------------------------------------
create function public.team_role(p_team_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select m.role from public.team_members m
  where m.team_id = p_team_id and m.user_id = auth.uid()
$$;
create function public.is_team_member(p_team_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.team_role(p_team_id) is not null
$$;
create function public.is_team_manager(p_team_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.team_role(p_team_id) in ('owner', 'admin'), false)
$$;
create function public.my_email()
returns text language plpgsql stable security definer set search_path = '' as $$
begin
  return (select lower(u.email) from auth.users u where u.id = auth.uid());
end;
$$;
create function prism_private.require_user()
returns uuid language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'Sign in first.';
  end if;
  return auth.uid();
end;
$$;

------------------------------------------------------------------------------
-- Row level security: members read their team's rows; nobody writes directly.
------------------------------------------------------------------------------
alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.team_invitations enable row level security;
alter table public.team_datasets enable row level security;
alter table public.team_submissions enable row level security;
alter table public.team_submission_items enable row level security;
alter table public.team_activity enable row level security;

revoke all on public.teams, public.team_members, public.team_invitations,
  public.team_datasets, public.team_submissions, public.team_submission_items,
  public.team_activity from public, anon, authenticated;
grant select on public.teams, public.team_members, public.team_invitations,
  public.team_datasets, public.team_submissions, public.team_submission_items,
  public.team_activity to authenticated;

create policy "members or invitees read teams" on public.teams for select to authenticated
  using (public.is_team_member(id) or exists (
    select 1 from public.team_invitations i
    where i.team_id = teams.id and i.status = 'pending' and i.email = public.my_email()));
create policy "members read membership" on public.team_members for select to authenticated
  using (public.is_team_member(team_id));
create policy "members and invitee read invitations" on public.team_invitations for select to authenticated
  using (public.is_team_member(team_id) or email = public.my_email());
create policy "members read team datasets" on public.team_datasets for select to authenticated
  using (public.is_team_member(team_id));
create policy "members read submissions" on public.team_submissions for select to authenticated
  using (public.is_team_member(team_id));
create policy "members read submission items" on public.team_submission_items for select to authenticated
  using (exists (select 1 from public.team_submissions s
    where s.id = submission_id and public.is_team_member(s.team_id)));
create policy "members read activity" on public.team_activity for select to authenticated
  using (public.is_team_member(team_id));

-- my_email is used inside policies; it only returns the caller's own email.
revoke all on function public.my_email() from public, anon;
grant execute on function public.my_email() to authenticated;

------------------------------------------------------------------------------
-- Activity log: written only by these triggers.
------------------------------------------------------------------------------
create function prism_private.log_team_activity(
  p_team_id uuid, p_action text, p_summary text, p_details jsonb default '{}')
returns void language plpgsql security definer set search_path = '' as $$
begin
  -- Skip rows whose team is being deleted (cascade).
  if not exists (select 1 from public.teams t where t.id = p_team_id) then return; end if;
  insert into public.team_activity(team_id, actor_id, actor_email, action, summary, details)
  values (p_team_id, auth.uid(), public.my_email(), p_action, p_summary, coalesce(p_details, '{}'));
end;
$$;

create function prism_private.member_label(p_team_id uuid, p_user_id uuid)
returns text language plpgsql stable security definer set search_path = '' as $$
begin
  return coalesce(
    (select m.email from public.team_members m where m.team_id = p_team_id and m.user_id = p_user_id),
    (select lower(u.email) from auth.users u where u.id = p_user_id),
    'a member');
end;
$$;

create function prism_private.teams_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform prism_private.log_team_activity(new.id, 'team.created', format('created the team "%s"', new.name));
  elsif new.name is distinct from old.name or new.description is distinct from old.description then
    perform prism_private.log_team_activity(new.id, 'team.updated',
      case when new.name is distinct from old.name
        then format('renamed the team from "%s" to "%s"', old.name, new.name)
        else 'edited the team description' end,
      jsonb_build_object('old_name', old.name, 'new_name', new.name));
  end if;
  return null;
end;
$$;
create trigger teams_activity after insert or update on public.teams
  for each row execute function prism_private.teams_activity();

create function prism_private.members_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
declare who text;
begin
  if tg_op = 'INSERT' then
    if new.role <> 'owner' then
      perform prism_private.log_team_activity(new.team_id, 'member.joined',
        case when new.user_id = auth.uid() then format('joined the team as %s', new.role)
          else format('added %s to the team as %s', coalesce(new.email, 'a member'), new.role) end,
        jsonb_build_object('user_id', new.user_id, 'role', new.role));
    end if;
  elsif tg_op = 'UPDATE' then
    if new.role is distinct from old.role then
      perform prism_private.log_team_activity(new.team_id, 'member.role_changed',
        format('changed %s''s role from %s to %s', coalesce(new.email, 'a member'), old.role, new.role),
        jsonb_build_object('user_id', new.user_id, 'old_role', old.role, 'new_role', new.role));
    end if;
  else
    who := coalesce(old.email, 'a member');
    if old.user_id = auth.uid() then
      perform prism_private.log_team_activity(old.team_id, 'member.left', 'left the team',
        jsonb_build_object('user_id', old.user_id));
    else
      perform prism_private.log_team_activity(old.team_id, 'member.removed', format('removed %s from the team', who),
        jsonb_build_object('user_id', old.user_id, 'role', old.role));
    end if;
  end if;
  return null;
end;
$$;
create trigger team_members_activity after insert or update or delete on public.team_members
  for each row execute function prism_private.members_activity();

create function prism_private.invitations_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform prism_private.log_team_activity(new.team_id, 'invitation.sent',
      format('invited %s as %s', new.email, new.role), jsonb_build_object('email', new.email, 'role', new.role));
  elsif new.status is distinct from old.status then
    perform prism_private.log_team_activity(new.team_id, 'invitation.' || new.status,
      case new.status
        when 'accepted' then format('accepted the invitation (as %s)', new.role)
        when 'declined' then 'declined the invitation'
        else format('cancelled the invitation for %s', new.email) end,
      jsonb_build_object('email', new.email));
  end if;
  return null;
end;
$$;
create trigger team_invitations_activity after insert or update on public.team_invitations
  for each row execute function prism_private.invitations_activity();

create function prism_private.submissions_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
declare items integer;
begin
  if tg_op = 'INSERT' then
    perform prism_private.log_team_activity(new.team_id, 'submission.created',
      format('submitted %s "%s" for review', replace(new.type, '_', ' '), new.name),
      jsonb_build_object('submission_id', new.id, 'dataset_id', new.dataset_id));
  elsif new.status is distinct from old.status then
    select count(*) - 1 into items from public.team_submission_items where submission_id = new.id;
    perform prism_private.log_team_activity(new.team_id, 'submission.' || new.status,
      format('%s %s''s %s "%s"%s',
        case new.status when 'approved' then 'approved' when 'rejected' then 'rejected' else 'withdrew' end,
        prism_private.member_label(new.team_id, new.submitted_by),
        replace(new.type, '_', ' '), new.name,
        case when new.status = 'approved' and items > 0 then format(' (+%s linked datasets)', items) else '' end),
      jsonb_build_object('submission_id', new.id, 'note', new.review_note));
  end if;
  return null;
end;
$$;
create trigger team_submissions_activity after insert or update on public.team_submissions
  for each row execute function prism_private.submissions_activity();

create function prism_private.team_datasets_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform prism_private.log_team_activity(new.team_id, 'data.added',
      format('added %s "%s" to team data', replace(new.type, '_', ' '), new.name),
      jsonb_build_object('team_dataset_id', new.id, 'contributed_by', new.contributed_by));
  elsif tg_op = 'UPDATE' then
    if new.payload is distinct from old.payload or new.name is distinct from old.name then
      perform prism_private.log_team_activity(new.team_id, 'data.updated',
        format('updated %s "%s" to version %s', replace(new.type, '_', ' '), new.name, new.version),
        jsonb_build_object('team_dataset_id', new.id, 'contributed_by', new.contributed_by));
    end if;
  else
    perform prism_private.log_team_activity(old.team_id, 'data.removed',
      format('removed %s "%s" from team data', replace(old.type, '_', ' '), old.name),
      jsonb_build_object('team_dataset_id', old.id));
  end if;
  return null;
end;
$$;
create trigger team_datasets_activity after insert or update or delete on public.team_datasets
  for each row execute function prism_private.team_datasets_activity();

------------------------------------------------------------------------------
-- Team management functions
------------------------------------------------------------------------------
create function public.create_team(p_name text, p_description text default '')
returns public.teams language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := prism_private.require_user();
  team public.teams;
begin
  insert into public.teams(name, description, created_by)
  values (btrim(p_name), btrim(coalesce(p_description, '')), actor) returning * into team;
  insert into public.team_members(team_id, user_id, role, email)
  values (team.id, actor, 'owner', public.my_email());
  return team;
end;
$$;

create function public.update_team(p_team_id uuid, p_name text, p_description text)
returns public.teams language plpgsql security definer set search_path = '' as $$
declare team public.teams;
begin
  perform prism_private.require_user();
  if public.team_role(p_team_id) is distinct from 'owner' then
    raise exception using errcode = '42501', message = 'Only the team Owner can edit the team.';
  end if;
  update public.teams set name = btrim(p_name), description = btrim(coalesce(p_description, '')),
    updated_at = now() where id = p_team_id returning * into team;
  return team;
end;
$$;

create function public.delete_team(p_team_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform prism_private.require_user();
  if public.team_role(p_team_id) is distinct from 'owner' then
    raise exception using errcode = '42501', message = 'Only the team Owner can delete the team.';
  end if;
  delete from public.teams where id = p_team_id;
end;
$$;

create function public.invite_to_team(p_team_id uuid, p_email text, p_role text default 'member')
returns public.team_invitations language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := prism_private.require_user();
  addr text := lower(btrim(p_email));
  inv public.team_invitations;
begin
  if not public.is_team_manager(p_team_id) then
    raise exception using errcode = '42501', message = 'Only Owners and Admins can invite members.';
  end if;
  if p_role not in ('admin', 'member') then
    raise exception using errcode = '22023', message = 'Role must be Admin or Member.';
  end if;
  if p_role = 'admin' and public.team_role(p_team_id) <> 'owner' then
    raise exception using errcode = '42501', message = 'Only the Owner can invite Admins.';
  end if;
  if addr !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception using errcode = '22023', message = 'Enter a valid email address.';
  end if;
  if exists (select 1 from public.team_members m where m.team_id = p_team_id and lower(m.email) = addr) then
    raise exception using errcode = '23505', message = 'That person is already a member.';
  end if;
  if exists (select 1 from public.team_invitations i
      where i.team_id = p_team_id and i.email = addr and i.status = 'pending') then
    raise exception using errcode = '23505', message = 'That person already has a pending invitation.';
  end if;
  insert into public.team_invitations(team_id, email, role, invited_by)
  values (p_team_id, addr, p_role, actor) returning * into inv;
  return inv;
end;
$$;

create function public.cancel_invitation(p_invitation_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare inv public.team_invitations;
begin
  perform prism_private.require_user();
  select * into inv from public.team_invitations where id = p_invitation_id for update;
  if inv.id is null or not public.is_team_manager(inv.team_id) then
    raise exception using errcode = '42501', message = 'Only Owners and Admins can cancel invitations.';
  end if;
  if inv.status <> 'pending' then
    raise exception using errcode = '22023', message = 'This invitation is no longer pending.';
  end if;
  update public.team_invitations set status = 'cancelled', responded_at = now() where id = inv.id;
end;
$$;

create function public.respond_to_invitation(p_invitation_id uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := prism_private.require_user();
  inv public.team_invitations;
begin
  select * into inv from public.team_invitations where id = p_invitation_id for update;
  if inv.id is null or inv.email is distinct from public.my_email() then
    raise exception using errcode = '42501', message = 'This invitation is not for your account.';
  end if;
  if inv.status <> 'pending' then
    raise exception using errcode = '22023', message = 'This invitation is no longer pending.';
  end if;
  update public.team_invitations
    set status = case when p_accept then 'accepted' else 'declined' end, responded_at = now()
    where id = inv.id;
  if p_accept then
    insert into public.team_members(team_id, user_id, role, email)
    values (inv.team_id, actor, inv.role, inv.email)
    on conflict (team_id, user_id) do nothing;
  end if;
end;
$$;

create function public.set_member_role(p_team_id uuid, p_user_id uuid, p_role text)
returns void language plpgsql security definer set search_path = '' as $$
declare current_role_ text;
begin
  perform prism_private.require_user();
  if public.team_role(p_team_id) is distinct from 'owner' then
    raise exception using errcode = '42501', message = 'Only the Owner can change roles.';
  end if;
  if p_role not in ('admin', 'member') then
    raise exception using errcode = '22023', message = 'Role must be Admin or Member.';
  end if;
  select role into current_role_ from public.team_members where team_id = p_team_id and user_id = p_user_id;
  if current_role_ is null then
    raise exception using errcode = '22023', message = 'That person is not a member.';
  end if;
  if current_role_ = 'owner' then
    raise exception using errcode = '22023', message = 'The Owner''s role cannot be changed. Transfer ownership instead.';
  end if;
  update public.team_members set role = p_role where team_id = p_team_id and user_id = p_user_id;
end;
$$;

create function public.transfer_team_ownership(p_team_id uuid, p_user_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare actor uuid := prism_private.require_user();
begin
  if public.team_role(p_team_id) is distinct from 'owner' then
    raise exception using errcode = '42501', message = 'Only the Owner can transfer ownership.';
  end if;
  if p_user_id = actor or not exists (select 1 from public.team_members
      where team_id = p_team_id and user_id = p_user_id) then
    raise exception using errcode = '22023', message = 'Choose another member of this team.';
  end if;
  update public.team_members set role = 'admin' where team_id = p_team_id and user_id = actor;
  update public.team_members set role = 'owner' where team_id = p_team_id and user_id = p_user_id;
end;
$$;

create function public.remove_team_member(p_team_id uuid, p_user_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := prism_private.require_user();
  my_role text := public.team_role(p_team_id);
  their_role text;
begin
  select role into their_role from public.team_members where team_id = p_team_id and user_id = p_user_id;
  if their_role is null then
    raise exception using errcode = '22023', message = 'That person is not a member.';
  end if;
  if their_role = 'owner' then
    raise exception using errcode = '22023', message = 'The Owner cannot leave or be removed. Transfer ownership or delete the team.';
  end if;
  if p_user_id <> actor and not (my_role = 'owner' or (my_role = 'admin' and their_role = 'member')) then
    raise exception using errcode = '42501', message = 'You do not have permission to remove this member.';
  end if;
  delete from public.team_members where team_id = p_team_id and user_id = p_user_id;
end;
$$;

------------------------------------------------------------------------------
-- Submissions and team data
------------------------------------------------------------------------------
-- Submit one of your own datasets. Its private dependencies that you own are
-- snapshotted with it so the team copy keeps its flows and units. Public
-- dependencies are left as references, since everyone can read them.
create function public.submit_dataset_to_team(p_team_id uuid, p_dataset_id uuid, p_note text default '')
returns public.team_submissions language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := prism_private.require_user();
  root public.datasets;
  sub public.team_submissions;
begin
  if not public.is_team_member(p_team_id) then
    raise exception using errcode = '42501', message = 'Only team members can submit data to this team.';
  end if;
  select * into root from public.datasets where id = p_dataset_id;
  if root.id is null or root.created_by is distinct from actor then
    raise exception using errcode = '42501', message = 'You can only submit datasets you own.';
  end if;
  if exists (select 1 from public.team_submissions s where s.team_id = p_team_id
      and s.dataset_id = p_dataset_id and s.status = 'pending') then
    raise exception using errcode = '23505', message = 'This dataset already has a pending submission for this team.';
  end if;
  insert into public.team_submissions(team_id, dataset_id, type, name, note, submitted_by)
  values (p_team_id, root.id, root.type, root.name, btrim(coalesce(p_note, '')), actor)
  returning * into sub;

  insert into public.team_submission_items(submission_id, dataset_id, is_root, type, name, description, payload)
  values (sub.id, root.id, true, root.type, root.name, root.description, root.payload);

  with recursive reachable(id) as (
    select root.id
    union
    select r.target_dataset_id from reachable p
    join public.dataset_references r on r.source_dataset_id = p.id
    join public.datasets t on t.id = r.target_dataset_id
    where t.visibility = 'private' and t.created_by = actor
  )
  insert into public.team_submission_items(submission_id, dataset_id, is_root, type, name, description, payload)
  select sub.id, d.id, false, d.type, d.name, d.description, d.payload
  from reachable x join public.datasets d on d.id = x.id
  where d.id <> root.id and d.visibility = 'private' and d.created_by = actor;

  return sub;
end;
$$;

create function public.withdraw_submission(p_submission_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare sub public.team_submissions;
begin
  perform prism_private.require_user();
  select * into sub from public.team_submissions where id = p_submission_id for update;
  if sub.id is null or sub.submitted_by is distinct from auth.uid() then
    raise exception using errcode = '42501', message = 'Only the person who submitted this can withdraw it.';
  end if;
  if sub.status <> 'pending' then
    raise exception using errcode = '22023', message = 'This submission is no longer pending.';
  end if;
  update public.team_submissions set status = 'withdrawn', reviewed_at = now() where id = sub.id;
end;
$$;

create function public.review_submission(p_submission_id uuid, p_approve boolean, p_note text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := prism_private.require_user();
  sub public.team_submissions;
begin
  select * into sub from public.team_submissions where id = p_submission_id for update;
  if sub.id is null or not public.is_team_manager(sub.team_id) then
    raise exception using errcode = '42501', message = 'Only Owners and Admins can review submissions.';
  end if;
  if sub.status <> 'pending' then
    raise exception using errcode = '22023', message = 'This submission is no longer pending.';
  end if;
  update public.team_submissions
    set status = case when p_approve then 'approved' else 'rejected' end,
        reviewed_by = actor, review_note = btrim(coalesce(p_note, '')), reviewed_at = now()
    where id = sub.id;
  if p_approve then
    insert into public.team_datasets(team_id, source_dataset_id, type, name, description, payload,
      contributed_by, approved_by)
    select sub.team_id, i.dataset_id, i.type, i.name, i.description, i.payload, sub.submitted_by, actor
    from public.team_submission_items i where i.submission_id = sub.id
    order by i.is_root  -- dependencies first, then the submitted dataset
    on conflict (team_id, source_dataset_id) do update
      set name = excluded.name, description = excluded.description, payload = excluded.payload,
          type = excluded.type, contributed_by = excluded.contributed_by, approved_by = excluded.approved_by,
          version = public.team_datasets.version + 1, updated_at = now()
      where public.team_datasets.payload is distinct from excluded.payload
         or public.team_datasets.name is distinct from excluded.name;
  end if;
end;
$$;

create function public.remove_team_dataset(p_team_dataset_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare tid uuid;
begin
  perform prism_private.require_user();
  select team_id into tid from public.team_datasets where id = p_team_dataset_id;
  if tid is null or not public.is_team_manager(tid) then
    raise exception using errcode = '42501', message = 'Only Owners and Admins can remove team data.';
  end if;
  delete from public.team_datasets where id = p_team_dataset_id;
end;
$$;

------------------------------------------------------------------------------
-- Grants
------------------------------------------------------------------------------
revoke all on all functions in schema prism_private from public, anon, authenticated;
revoke all on function
  public.team_role(uuid), public.is_team_member(uuid), public.is_team_manager(uuid),
  public.create_team(text, text), public.update_team(uuid, text, text), public.delete_team(uuid),
  public.invite_to_team(uuid, text, text), public.cancel_invitation(uuid),
  public.respond_to_invitation(uuid, boolean), public.set_member_role(uuid, uuid, text),
  public.transfer_team_ownership(uuid, uuid), public.remove_team_member(uuid, uuid),
  public.submit_dataset_to_team(uuid, uuid, text), public.withdraw_submission(uuid),
  public.review_submission(uuid, boolean, text), public.remove_team_dataset(uuid)
  from public, anon;
grant execute on function
  public.team_role(uuid), public.is_team_member(uuid), public.is_team_manager(uuid),
  public.create_team(text, text), public.update_team(uuid, text, text), public.delete_team(uuid),
  public.invite_to_team(uuid, text, text), public.cancel_invitation(uuid),
  public.respond_to_invitation(uuid, boolean), public.set_member_role(uuid, uuid, text),
  public.transfer_team_ownership(uuid, uuid), public.remove_team_member(uuid, uuid),
  public.submit_dataset_to_team(uuid, uuid, text), public.withdraw_submission(uuid),
  public.review_submission(uuid, boolean, text), public.remove_team_dataset(uuid)
  to authenticated;

commit;
