-- Team features: teams with Owner/Admin/Member roles, email invitations that
-- the invitee accepts or declines, a team catalog of shared dataset snapshots,
-- submissions reviewed under each team's approval rules, an automatic activity
-- log, in-app notifications, invite links, dataset claims and tags, and copying
-- team data back into a member's own datasets.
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
  approvals_required integer not null default 1 check (approvals_required between 1 and 5),
  members_can_review boolean not null default false,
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
  tags text[] not null default '{}',
  claimed_by uuid references auth.users(id) on delete set null,
  claimed_at timestamptz,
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
  tags text[] not null default '{}',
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

-- One row per reviewer approval; a submission merges once enough exist.
create table public.team_submission_approvals (
  submission_id uuid not null references public.team_submissions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (submission_id, user_id)
);

-- One shareable join link per team (replaced when regenerated).
create table public.team_invite_links (
  team_id uuid primary key references public.teams(id) on delete cascade,
  code text not null unique,
  role text not null default 'member' check (role in ('admin', 'member')),
  expires_at timestamptz not null,
  active boolean not null default true,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

-- In-app notifications, written only by triggers.
create table public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  team_id uuid references public.teams(id) on delete cascade,
  kind text not null,
  message text not null,
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications(user_id, created_at desc);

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
alter table public.team_submission_approvals enable row level security;
alter table public.team_invite_links enable row level security;
alter table public.notifications enable row level security;

revoke all on public.teams, public.team_members, public.team_invitations,
  public.team_datasets, public.team_submissions, public.team_submission_items,
  public.team_activity, public.team_submission_approvals, public.team_invite_links,
  public.notifications from public, anon, authenticated;
grant select on public.team_submission_approvals, public.team_invite_links, public.notifications to authenticated;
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
create policy "members read approvals" on public.team_submission_approvals for select to authenticated
  using (exists (select 1 from public.team_submissions s
    where s.id = submission_id and public.is_team_member(s.team_id)));
create policy "managers read invite link" on public.team_invite_links for select to authenticated
  using (public.is_team_manager(team_id));
create policy "users read own notifications" on public.notifications for select to authenticated
  using (user_id = auth.uid());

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
      jsonb_build_object('submission_id', new.id, 'source_dataset_id', new.dataset_id));
  elsif new.status is distinct from old.status then
    select count(*) - 1 into items from public.team_submission_items where submission_id = new.id;
    perform prism_private.log_team_activity(new.team_id, 'submission.' || new.status,
      format('%s %s''s %s "%s"%s',
        case new.status when 'approved' then 'approved' when 'rejected' then 'rejected' else 'withdrew' end,
        prism_private.member_label(new.team_id, new.submitted_by),
        replace(new.type, '_', ' '), new.name,
        case when new.status = 'approved' and items > 0 then format(' (+%s linked datasets)', items) else '' end),
      jsonb_build_object('submission_id', new.id, 'source_dataset_id', new.dataset_id, 'note', new.review_note));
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
      jsonb_build_object('team_dataset_id', new.id, 'source_dataset_id', new.source_dataset_id, 'contributed_by', new.contributed_by));
  elsif tg_op = 'UPDATE' then
    if new.payload is distinct from old.payload or new.name is distinct from old.name then
      perform prism_private.log_team_activity(new.team_id, 'data.updated',
        format('updated %s "%s" to version %s', replace(new.type, '_', ' '), new.name, new.version),
        jsonb_build_object('team_dataset_id', new.id, 'source_dataset_id', new.source_dataset_id, 'contributed_by', new.contributed_by));
    end if;
    if new.claimed_by is distinct from old.claimed_by then
      perform prism_private.log_team_activity(new.team_id, 'data.' || case when new.claimed_by is null then 'released' else 'claimed' end,
        case when new.claimed_by is null
          then format('released %s "%s"%s', replace(new.type, '_', ' '), new.name,
            case when old.claimed_by is distinct from auth.uid() then format(' (claimed by %s)', prism_private.member_label(new.team_id, old.claimed_by)) else '' end)
          else format('started editing %s "%s"', replace(new.type, '_', ' '), new.name) end,
        jsonb_build_object('team_dataset_id', new.id, 'source_dataset_id', new.source_dataset_id));
    end if;
    if new.tags is distinct from old.tags then
      perform prism_private.log_team_activity(new.team_id, 'data.tagged',
        format('tagged %s "%s": %s', replace(new.type, '_', ' '), new.name,
          coalesce(nullif(array_to_string(new.tags, ', '), ''), 'no tags')),
        jsonb_build_object('team_dataset_id', new.id, 'source_dataset_id', new.source_dataset_id));
    end if;
  else
    perform prism_private.log_team_activity(old.team_id, 'data.removed',
      format('removed %s "%s" from team data', replace(old.type, '_', ' '), old.name),
      jsonb_build_object('team_dataset_id', old.id, 'source_dataset_id', old.source_dataset_id));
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
  insert into public.notifications(user_id, kind, message, link)
  select m.user_id, 'team.deleted', format('"%s" was deleted by its Owner', t.name), '/teams'
  from public.team_members m join public.teams t on t.id = m.team_id
  where m.team_id = p_team_id and m.user_id <> auth.uid();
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
  -- Don't leave their work hanging: withdraw pending submissions, release claims.
  update public.team_submissions set status = 'withdrawn', reviewed_at = now()
    where team_id = p_team_id and submitted_by = p_user_id and status = 'pending';
  update public.team_datasets set claimed_by = null, claimed_at = null
    where team_id = p_team_id and claimed_by = p_user_id;
  delete from public.team_members where team_id = p_team_id and user_id = p_user_id;
end;
$$;

------------------------------------------------------------------------------
-- Submissions and team data
------------------------------------------------------------------------------
-- Submit one of your own datasets. Its private dependencies that you own are
-- snapshotted with it so the team copy keeps its flows and units. Public
-- dependencies are left as references, since everyone can read them.
create function public.submit_dataset_to_team(p_team_id uuid, p_dataset_id uuid, p_note text default '',
  p_tags text[] default '{}')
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
  insert into public.team_submissions(team_id, dataset_id, type, name, note, tags, submitted_by)
  values (p_team_id, root.id, root.type, root.name, btrim(coalesce(p_note, '')),
    prism_private.clean_tags(p_tags), actor)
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

-- Owners/Admins review; Members too when the team allows it. Nobody reviews
-- their own submission. Approvals accumulate until the team's required count
-- is reached, then the snapshot is merged into team_datasets atomically.
create function public.can_review_team(p_team_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_team_manager(p_team_id) or (public.team_role(p_team_id) = 'member'
    and coalesce((select t.members_can_review from public.teams t where t.id = p_team_id), false))
$$;

create function public.review_submission(p_submission_id uuid, p_approve boolean, p_note text default '')
returns text language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := prism_private.require_user();
  sub public.team_submissions;
  needed integer;
  got integer;
begin
  select * into sub from public.team_submissions where id = p_submission_id for update;
  if sub.id is null or not public.can_review_team(sub.team_id) then
    raise exception using errcode = '42501', message = 'You do not have permission to review this submission.';
  end if;
  if sub.submitted_by = actor then
    raise exception using errcode = '42501', message = 'You cannot review your own submission.';
  end if;
  if sub.status <> 'pending' then
    raise exception using errcode = '22023', message = 'This submission is no longer pending.';
  end if;
  if not p_approve then
    update public.team_submissions set status = 'rejected', reviewed_by = actor,
      review_note = btrim(coalesce(p_note, '')), reviewed_at = now() where id = sub.id;
    return 'rejected';
  end if;
  insert into public.team_submission_approvals(submission_id, user_id) values (sub.id, actor)
  on conflict do nothing;
  select approvals_required into needed from public.teams where id = sub.team_id;
  select count(*) into got from public.team_submission_approvals where submission_id = sub.id;
  if got < needed then
    perform prism_private.log_team_activity(sub.team_id, 'submission.approval',
      format('approved %s''s %s "%s" (%s of %s)', prism_private.member_label(sub.team_id, sub.submitted_by),
        replace(sub.type, '_', ' '), sub.name, got, needed),
      jsonb_build_object('submission_id', sub.id, 'source_dataset_id', sub.dataset_id));
    perform prism_private.notify(sub.submitted_by, sub.team_id, 'submission.approval',
      format('%s approved "%s" (%s of %s approvals)', prism_private.member_label(sub.team_id, actor), sub.name, got, needed),
      format('/teams/%s/reviews', sub.team_id));
    return 'approval_recorded';
  end if;
  update public.team_submissions set status = 'approved', reviewed_by = actor,
    review_note = btrim(coalesce(p_note, '')), reviewed_at = now() where id = sub.id;
  insert into public.team_datasets(team_id, source_dataset_id, type, name, description, payload,
    contributed_by, approved_by, tags)
  select sub.team_id, i.dataset_id, i.type, i.name, i.description, i.payload, sub.submitted_by, actor,
    case when i.is_root then sub.tags else '{}' end
  from public.team_submission_items i where i.submission_id = sub.id
  order by i.is_root  -- dependencies first, then the submitted dataset
  on conflict (team_id, source_dataset_id) do update
    set name = excluded.name, description = excluded.description, payload = excluded.payload,
        type = excluded.type, contributed_by = excluded.contributed_by, approved_by = excluded.approved_by,
        tags = (select coalesce(array_agg(distinct x order by x), '{}') from unnest(public.team_datasets.tags || excluded.tags) x),
        version = public.team_datasets.version + 1, updated_at = now(),
        claimed_by = case when public.team_datasets.claimed_by = excluded.contributed_by then null else public.team_datasets.claimed_by end,
        claimed_at = case when public.team_datasets.claimed_by = excluded.contributed_by then null else public.team_datasets.claimed_at end
    where public.team_datasets.payload is distinct from excluded.payload
       or public.team_datasets.name is distinct from excluded.name;
  return 'approved';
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
-- Helpers for tags and notifications
------------------------------------------------------------------------------
create function prism_private.clean_tags(p_tags text[])
returns text[] language sql immutable set search_path = '' as $$
  select coalesce(array_agg(distinct t order by t), '{}') from (
    select left(btrim(x), 40) t from unnest(coalesce(p_tags, '{}')) x where btrim(x) <> '') s
$$;

create function prism_private.notify(p_user uuid, p_team uuid, p_kind text, p_message text, p_link text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user is null or p_user = auth.uid() then return; end if;
  -- Rows removed by a team deletion cascade: the team is already gone.
  if p_team is not null and not exists (select 1 from public.teams t where t.id = p_team) then return; end if;
  insert into public.notifications(user_id, team_id, kind, message, link)
  values (p_user, p_team, p_kind, p_message, p_link);
end;
$$;

create function prism_private.notify_reviewers(p_team uuid, p_except uuid, p_kind text, p_message text, p_link text)
returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select m.user_id from public.team_members m join public.teams t on t.id = m.team_id
    where m.team_id = p_team and m.user_id <> p_except
      and (m.role in ('owner', 'admin') or t.members_can_review) loop
    perform prism_private.notify(r.user_id, p_team, p_kind, p_message, p_link);
  end loop;
end;
$$;

create function prism_private.notify_managers(p_team uuid, p_kind text, p_message text, p_link text)
returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select user_id from public.team_members where team_id = p_team and role in ('owner', 'admin') loop
    perform prism_private.notify(r.user_id, p_team, p_kind, p_message, p_link);
  end loop;
end;
$$;

-- Notification triggers run after the activity triggers on the same tables.
create function prism_private.notifications_on_invitation()
returns trigger language plpgsql security definer set search_path = '' as $$
declare invitee uuid; team_name text;
begin
  select name into team_name from public.teams where id = new.team_id;
  if tg_op = 'INSERT' or (new.status = 'pending' and new.created_at is distinct from old.created_at) then
    select u.id into invitee from auth.users u where lower(u.email) = new.email;
    perform prism_private.notify(invitee, new.team_id, 'invitation',
      format('%s invited you to join "%s" as %s', coalesce(public.my_email(), 'Someone'), team_name, new.role), '/teams');
  end if;
  return null;
end;
$$;
create trigger team_invitations_notify after insert or update on public.team_invitations
  for each row execute function prism_private.notifications_on_invitation();

create function prism_private.notifications_on_member()
returns trigger language plpgsql security definer set search_path = '' as $$
declare team_name text;
begin
  select name into team_name from public.teams where id = coalesce(new.team_id, old.team_id);
  if team_name is null then return null; end if;
  if tg_op = 'INSERT' and new.role <> 'owner' then
    perform prism_private.notify_managers(new.team_id, 'member.joined',
      format('%s joined "%s"', coalesce(new.email, 'Someone'), team_name), format('/teams/%s/members', new.team_id));
  elsif tg_op = 'UPDATE' and new.role is distinct from old.role then
    perform prism_private.notify(new.user_id, new.team_id, 'member.role',
      format('Your role in "%s" is now %s', team_name, new.role), format('/teams/%s/settings', new.team_id));
  elsif tg_op = 'DELETE' and old.user_id is distinct from auth.uid() then
    perform prism_private.notify(old.user_id, null, 'member.removed',
      format('You were removed from "%s"', team_name), '/teams');
  elsif tg_op = 'DELETE' then
    perform prism_private.notify_managers(old.team_id, 'member.left',
      format('%s left "%s"', coalesce(old.email, 'Someone'), team_name), format('/teams/%s/members', old.team_id));
  end if;
  return null;
end;
$$;
create trigger team_members_notify after insert or update or delete on public.team_members
  for each row execute function prism_private.notifications_on_member();

create function prism_private.notifications_on_submission()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform prism_private.notify_reviewers(new.team_id, new.submitted_by, 'submission.created',
      format('%s submitted "%s" for review', prism_private.member_label(new.team_id, new.submitted_by), new.name),
      format('/teams/%s/reviews', new.team_id));
  elsif new.status is distinct from old.status and new.status in ('approved', 'rejected') then
    perform prism_private.notify(new.submitted_by, new.team_id, 'submission.' || new.status,
      case new.status when 'approved' then format('"%s" was approved and added to Team Data', new.name)
        else format('"%s" was rejected%s', new.name, case when new.review_note <> '' then ': ' || new.review_note else '' end) end,
      format('/teams/%s/%s', new.team_id, case new.status when 'approved' then 'data' else 'reviews' end));
  end if;
  return null;
end;
$$;
create trigger team_submissions_notify after insert or update on public.team_submissions
  for each row execute function prism_private.notifications_on_submission();

create function prism_private.notifications_on_team_dataset()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    perform prism_private.notify(old.contributed_by, old.team_id, 'data.removed',
      format('"%s" was removed from team data', old.name), format('/teams/%s/activity', old.team_id));
  elsif old.claimed_by is not null and new.claimed_by is null and old.claimed_by is distinct from auth.uid() then
    perform prism_private.notify(old.claimed_by, new.team_id, 'data.released',
      format('Your claim on "%s" was released by %s', new.name, coalesce(public.my_email(), 'an admin')),
      format('/teams/%s/data', new.team_id));
  end if;
  return null;
end;
$$;
create trigger team_datasets_notify after update or delete on public.team_datasets
  for each row execute function prism_private.notifications_on_team_dataset();

create function public.mark_notifications_read(p_ids bigint[] default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform prism_private.require_user();
  update public.notifications set read_at = now()
  where user_id = auth.uid() and read_at is null and (p_ids is null or id = any(p_ids));
end;
$$;

------------------------------------------------------------------------------
-- Review rules, resending invitations, invite links
------------------------------------------------------------------------------
create function public.set_team_review_rules(p_team_id uuid, p_approvals integer, p_members_can_review boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare old public.teams;
begin
  perform prism_private.require_user();
  if public.team_role(p_team_id) is distinct from 'owner' then
    raise exception using errcode = '42501', message = 'Only the Owner can change review rules.';
  end if;
  select * into old from public.teams where id = p_team_id;
  update public.teams set approvals_required = p_approvals, members_can_review = p_members_can_review,
    updated_at = now() where id = p_team_id;
  if old.approvals_required is distinct from p_approvals then
    perform prism_private.log_team_activity(p_team_id, 'team.rules', format('set required approvals to %s', p_approvals));
  end if;
  if old.members_can_review is distinct from p_members_can_review then
    perform prism_private.log_team_activity(p_team_id, 'team.rules',
      case when p_members_can_review then 'allowed Members to review submissions' else 'stopped Members from reviewing submissions' end);
  end if;
end;
$$;

create function public.resend_invitation(p_invitation_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare inv public.team_invitations;
begin
  perform prism_private.require_user();
  select * into inv from public.team_invitations where id = p_invitation_id;
  if inv.id is null or not public.is_team_manager(inv.team_id) then
    raise exception using errcode = '42501', message = 'Only Owners and Admins can resend invitations.';
  end if;
  if inv.status <> 'pending' then
    raise exception using errcode = '22023', message = 'This invitation is no longer pending.';
  end if;
  update public.team_invitations set created_at = now() where id = inv.id;
end;
$$;

create function public.create_invite_link(p_team_id uuid, p_role text default 'member', p_days integer default 7)
returns public.team_invite_links language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := prism_private.require_user();
  link public.team_invite_links;
begin
  if not public.is_team_manager(p_team_id) then
    raise exception using errcode = '42501', message = 'Only Owners and Admins can manage the invite link.';
  end if;
  if p_role not in ('admin', 'member') then
    raise exception using errcode = '22023', message = 'Role must be Admin or Member.';
  end if;
  if p_role = 'admin' and public.team_role(p_team_id) <> 'owner' then
    raise exception using errcode = '42501', message = 'Only the Owner can create links that grant Admin.';
  end if;
  if p_days not between 1 and 30 then
    raise exception using errcode = '22023', message = 'Links can last 1 to 30 days.';
  end if;
  insert into public.team_invite_links(team_id, code, role, expires_at, active, created_by)
  values (p_team_id, upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)), p_role,
    now() + make_interval(days => p_days), true, actor)
  on conflict (team_id) do update set code = excluded.code, role = excluded.role,
    expires_at = excluded.expires_at, active = true, created_by = excluded.created_by, created_at = now()
  returning * into link;
  perform prism_private.log_team_activity(p_team_id, 'invitation.link',
    format('created an invite link (%s, expires in %s days)', p_role, p_days));
  return link;
end;
$$;

create function public.disable_invite_link(p_team_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform prism_private.require_user();
  if not public.is_team_manager(p_team_id) then
    raise exception using errcode = '42501', message = 'Only Owners and Admins can manage the invite link.';
  end if;
  update public.team_invite_links set active = false where team_id = p_team_id and active;
  if found then perform prism_private.log_team_activity(p_team_id, 'invitation.link', 'turned off the invite link'); end if;
end;
$$;

-- What someone with a link sees before joining. Reveals nothing for bad codes.
create function public.invite_link_preview(p_code text)
returns table(team_id uuid, name text, description text, member_count bigint, role text, already_member boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform prism_private.require_user();
  return query select t.id, t.name, t.description,
    (select count(*) from public.team_members m where m.team_id = t.id), l.role, public.is_team_member(t.id)
  from public.team_invite_links l join public.teams t on t.id = l.team_id
  where l.code = upper(btrim(p_code)) and l.active and l.expires_at > now();
end;
$$;

create function public.join_team_with_link(p_code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := prism_private.require_user();
  link public.team_invite_links;
begin
  select * into link from public.team_invite_links where code = upper(btrim(p_code));
  if link.team_id is null or not link.active or link.expires_at <= now() then
    raise exception using errcode = '22023', message = 'This invite link is invalid or has expired. Ask a team Admin for a new one.';
  end if;
  if public.is_team_member(link.team_id) then return link.team_id; end if;
  update public.team_invitations set status = 'accepted', responded_at = now()
    where team_id = link.team_id and email = public.my_email() and status = 'pending';
  insert into public.team_members(team_id, user_id, role, email)
  values (link.team_id, actor, link.role, public.my_email());
  return link.team_id;
end;
$$;

------------------------------------------------------------------------------
-- Claims, tags, copying team data, export log
------------------------------------------------------------------------------
create function public.claim_team_dataset(p_team_dataset_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare d public.team_datasets;
begin
  perform prism_private.require_user();
  select * into d from public.team_datasets where id = p_team_dataset_id for update;
  if d.id is null or not public.is_team_member(d.team_id) then
    raise exception using errcode = '42501', message = 'Only team members can claim team data.';
  end if;
  if d.claimed_by is not null and d.claimed_by <> auth.uid() then
    raise exception using errcode = '23505',
      message = format('%s is already editing this dataset.', prism_private.member_label(d.team_id, d.claimed_by));
  end if;
  update public.team_datasets set claimed_by = auth.uid(), claimed_at = now() where id = d.id and claimed_by is null;
end;
$$;

create function public.release_team_dataset(p_team_dataset_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare d public.team_datasets;
begin
  perform prism_private.require_user();
  select * into d from public.team_datasets where id = p_team_dataset_id for update;
  if d.id is null or not (d.claimed_by = auth.uid() or public.is_team_manager(d.team_id)) then
    raise exception using errcode = '42501', message = 'Only the person who claimed it, or an Owner or Admin, can release it.';
  end if;
  update public.team_datasets set claimed_by = null, claimed_at = null where id = d.id and claimed_by is not null;
end;
$$;

create function public.set_team_dataset_tags(p_team_dataset_id uuid, p_tags text[])
returns void language plpgsql security definer set search_path = '' as $$
declare d public.team_datasets;
begin
  perform prism_private.require_user();
  select * into d from public.team_datasets where id = p_team_dataset_id;
  if d.id is null or not (public.is_team_manager(d.team_id)
      or (public.is_team_member(d.team_id) and d.contributed_by = auth.uid())) then
    raise exception using errcode = '42501', message = 'Only the contributor, an Owner or an Admin can change tags.';
  end if;
  update public.team_datasets set tags = prism_private.clean_tags(p_tags) where id = d.id;
end;
$$;

-- Copy a team dataset, and every team dataset it links to, into the caller's
-- own private datasets with new IDs. Links to public datasets are kept.
create function public.copy_team_dataset_to_mine(p_team_dataset_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := prism_private.require_user();
  root public.team_datasets;
  r record;
  pair record;
  body text;
  new_root uuid;
  missing text;
begin
  select * into root from public.team_datasets where id = p_team_dataset_id;
  if root.id is null or not public.is_team_member(root.team_id) then
    raise exception using errcode = '42501', message = 'Only team members can copy team data.';
  end if;
  create temp table if not exists pg_temp.copy_map(old_id uuid primary key, team_row uuid, new_id uuid) on commit drop;
  truncate pg_temp.copy_map;
  -- Team datasets reachable through payload references (by original ID).
  with recursive reach(source_id) as (
    select root.source_dataset_id
    union
    select ref.target_dataset_id from reach
    join public.team_datasets td on td.team_id = root.team_id and td.source_dataset_id = reach.source_id
    cross join lateral prism_private.extract_references(td.payload) ref
    where exists (select 1 from public.team_datasets x where x.team_id = root.team_id and x.source_dataset_id = ref.target_dataset_id)
  )
  insert into pg_temp.copy_map select td.source_dataset_id, td.id, gen_random_uuid()
  from reach join public.team_datasets td on td.team_id = root.team_id and td.source_dataset_id = reach.source_id;
  -- Anything else referenced must be public, or the copy would be broken.
  select string_agg(distinct ref.target_dataset_id::text, ', ') into missing
  from pg_temp.copy_map m join public.team_datasets td on td.id = m.team_row
  cross join lateral prism_private.extract_references(td.payload) ref
  where not exists (select 1 from pg_temp.copy_map x where x.old_id = ref.target_dataset_id)
    and not exists (select 1 from public.datasets p where p.id = ref.target_dataset_id and p.visibility = 'public');
  if missing is not null then
    raise exception using errcode = '23503',
      message = 'This dataset links to records that are not in the team or public, so it cannot be copied completely.';
  end if;
  -- Linked records first, the copied dataset last.
  for r in select m.*, td.type, td.name, td.description, td.payload from pg_temp.copy_map m
      join public.team_datasets td on td.id = m.team_row order by (m.team_row = root.id) loop
    body := r.payload::text;
    for pair in select old_id, new_id from pg_temp.copy_map loop
      body := replace(body, pair.old_id::text, pair.new_id::text);
    end loop;
    insert into public.datasets(id, type, name, description, payload, created_by, visibility)
    values (r.new_id, r.type, r.name, r.description, body::jsonb, actor, 'private');
    if r.team_row = root.id then new_root := r.new_id; end if;
  end loop;
  perform prism_private.log_team_activity(root.team_id, 'data.copied',
    format('copied %s "%s" to My Data%s', replace(root.type, '_', ' '), root.name,
      case when (select count(*) from pg_temp.copy_map) > 1
        then format(' (+%s linked datasets)', (select count(*) from pg_temp.copy_map) - 1) else '' end),
    jsonb_build_object('team_dataset_id', root.id, 'source_dataset_id', root.source_dataset_id));
  return new_root;
end;
$$;

create function public.log_team_export(p_team_id uuid, p_count integer, p_format text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform prism_private.require_user();
  if not public.is_team_member(p_team_id) then
    raise exception using errcode = '42501', message = 'Only team members can export team data.';
  end if;
  perform prism_private.log_team_activity(p_team_id, 'data.exported',
    format('exported %s team datasets (%s)', greatest(p_count, 0), left(coalesce(p_format, 'json'), 40)));
end;
$$;

------------------------------------------------------------------------------
-- Profiles: first and last name, visible to people who share a team.
-- Email lives in Supabase Auth; after a confirmed email change the app calls
-- sync_my_member_email so team member lists show the new address.
------------------------------------------------------------------------------
create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  first_name text not null default '' check (length(first_name) <= 100),
  last_name text not null default '' check (length(last_name) <= 100),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
revoke all on public.profiles from public, anon, authenticated;
grant select on public.profiles to authenticated;
create function public.shares_team_with(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.team_members a join public.team_members b on a.team_id = b.team_id
    where a.user_id = auth.uid() and b.user_id = p_user)
$$;
create policy "read own and teammates' profiles" on public.profiles for select to authenticated
  using (user_id = auth.uid() or public.shares_team_with(user_id));

create function public.update_my_profile(p_first_name text, p_last_name text)
returns public.profiles language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := prism_private.require_user();
  row_ public.profiles;
begin
  if length(btrim(coalesce(p_first_name, ''))) = 0 or length(btrim(coalesce(p_last_name, ''))) = 0 then
    raise exception using errcode = '22023', message = 'Enter both a first and a last name.';
  end if;
  insert into public.profiles(user_id, first_name, last_name)
  values (actor, btrim(p_first_name), btrim(p_last_name))
  on conflict (user_id) do update set first_name = excluded.first_name, last_name = excluded.last_name, updated_at = now()
  returning * into row_;
  return row_;
end;
$$;

-- Copy the caller's current (confirmed) Auth email into their team memberships.
create function public.sync_my_member_email()
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform prism_private.require_user();
  update public.team_members set email = public.my_email()
  where user_id = auth.uid() and email is distinct from public.my_email();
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
  public.submit_dataset_to_team(uuid, uuid, text, text[]), public.withdraw_submission(uuid),
  public.review_submission(uuid, boolean, text), public.remove_team_dataset(uuid),
  public.can_review_team(uuid), public.mark_notifications_read(bigint[]),
  public.set_team_review_rules(uuid, integer, boolean), public.resend_invitation(uuid),
  public.create_invite_link(uuid, text, integer), public.disable_invite_link(uuid),
  public.invite_link_preview(text), public.join_team_with_link(text),
  public.claim_team_dataset(uuid), public.release_team_dataset(uuid),
  public.set_team_dataset_tags(uuid, text[]), public.copy_team_dataset_to_mine(uuid),
  public.log_team_export(uuid, integer, text),
  public.shares_team_with(uuid), public.update_my_profile(text, text), public.sync_my_member_email()
  from public, anon;
grant execute on function
  public.team_role(uuid), public.is_team_member(uuid), public.is_team_manager(uuid),
  public.create_team(text, text), public.update_team(uuid, text, text), public.delete_team(uuid),
  public.invite_to_team(uuid, text, text), public.cancel_invitation(uuid),
  public.respond_to_invitation(uuid, boolean), public.set_member_role(uuid, uuid, text),
  public.transfer_team_ownership(uuid, uuid), public.remove_team_member(uuid, uuid),
  public.submit_dataset_to_team(uuid, uuid, text, text[]), public.withdraw_submission(uuid),
  public.review_submission(uuid, boolean, text), public.remove_team_dataset(uuid),
  public.can_review_team(uuid), public.mark_notifications_read(bigint[]),
  public.set_team_review_rules(uuid, integer, boolean), public.resend_invitation(uuid),
  public.create_invite_link(uuid, text, integer), public.disable_invite_link(uuid),
  public.invite_link_preview(text), public.join_team_with_link(text),
  public.claim_team_dataset(uuid), public.release_team_dataset(uuid),
  public.set_team_dataset_tags(uuid, text[]), public.copy_team_dataset_to_mine(uuid),
  public.log_team_export(uuid, integer, text),
  public.shares_team_with(uuid), public.update_my_profile(text, text), public.sync_my_member_email()
  to authenticated;

commit;
