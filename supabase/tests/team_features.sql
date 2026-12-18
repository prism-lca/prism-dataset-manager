-- Run after bootstrap.sql, seed.sql, 202609160001, 202610100001 and
-- 202612180002_team_features.sql in a disposable local PostgreSQL DB.
\set ON_ERROR_STOP on
begin;

create function pg_temp.assert_true(value boolean, message text) returns void
language plpgsql as $$ begin
  if value is distinct from true then raise exception 'Assertion failed: %', message; end if;
end $$;
create function pg_temp.expect_error(command text, expected_state text) returns void
language plpgsql as $$
declare caught boolean := false;
begin
  begin
    execute command;
  exception when others then
    if SQLSTATE <> expected_state then
      raise exception 'Expected %, got %: % (%)', expected_state, SQLSTATE, SQLERRM, command;
    end if;
    caught := true;
  end;
  if not caught then raise exception 'Expected % for %', expected_state, command; end if;
end $$;
create function pg_temp.as_user(p_id text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p_id, true), set_config('role', 'authenticated', true)
$$;
create function pg_temp.as_admin() returns void language sql as $$
  select set_config('role', 'postgres', true), set_config('request.jwt.claim.sub', '', true)
$$;

-- Local auth.users from bootstrap.sql has no email column; Supabase's does.
alter table auth.users add column if not exists email text;
grant select on auth.users to authenticated;
insert into auth.users(id, email) values
 ('a0000000-0000-4000-8000-00000000000a', 'Owner@Example.org'),
 ('b0000000-0000-4000-8000-00000000000b', 'admin@example.org'),
 ('c0000000-0000-4000-8000-00000000000c', 'member@example.org'),
 ('d0000000-0000-4000-8000-00000000000d', 'outsider@example.org');

-- Owner's personal data: a process referencing a private flow and a public flow.
insert into public.datasets(id, type, name, payload, visibility, created_by) values
 ('f0000000-0000-4000-8000-000000000001', 'flow', 'Public CO2', '{}', 'public', null);
insert into public.datasets(id, type, name, payload, visibility, created_by) values
 ('f0000000-0000-4000-8000-000000000002', 'flow', 'Polyester fiber', '{}', 'private', 'c0000000-0000-4000-8000-00000000000c'),
 ('f0000000-0000-4000-8000-000000000003', 'process', 'Fabric weaving',
  '{"exchanges":{"exchange":[{"referenceToFlowDataSet":{"refObjectId":"f0000000-0000-4000-8000-000000000002"}},{"referenceToFlowDataSet":{"refObjectId":"f0000000-0000-4000-8000-000000000001"}}]}}',
  'private', 'c0000000-0000-4000-8000-00000000000c');
set constraints all immediate;
select pg_temp.assert_true((select count(*) from public.dataset_references
  where source_dataset_id = 'f0000000-0000-4000-8000-000000000003') = 2, 'fixture references extracted');

-- Anonymous users cannot create teams.
select pg_temp.as_user('');
select pg_temp.expect_error($$select public.create_team('X')$$, '42501');

-- Owner creates a team.
select pg_temp.as_user('a0000000-0000-4000-8000-00000000000a');
create temp table t as select (public.create_team('Apparel Lab', 'T-shirt LCA')).id as id;
grant select on t to authenticated;
select pg_temp.assert_true((select role from public.team_members where team_id = (select id from t)
  and user_id = auth.uid()) = 'owner', 'creator is owner');
select pg_temp.assert_true((select email from public.team_members where user_id = auth.uid()) = 'owner@example.org', 'email lowercased');
select pg_temp.expect_error($$select public.create_team('   ')$$, '23514');

-- Invitations.
select public.invite_to_team((select id from t), ' Admin@Example.org ', 'admin');
select public.invite_to_team((select id from t), 'member@example.org');
select public.invite_to_team((select id from t), 'outsider@example.org');
select pg_temp.expect_error($$select public.invite_to_team((select id from t), 'member@example.org')$$, '23505');
select pg_temp.expect_error($$select public.invite_to_team((select id from t), 'not-an-email')$$, '22023');
select pg_temp.expect_error($$select public.invite_to_team((select id from t), 'owner@example.org')$$, '23505');

-- Outsider can see the team and their invite but not members; declines.
select pg_temp.as_user('d0000000-0000-4000-8000-00000000000d');
select pg_temp.assert_true((select count(*) from public.teams) = 1, 'invitee sees invited team');
select pg_temp.assert_true((select count(*) from public.team_invitations) = 1, 'invitee sees only own invitation');
select pg_temp.assert_true((select count(*) from public.team_members) = 0, 'invitee cannot read members');
select pg_temp.assert_true((select count(*) from public.team_activity) = 0, 'invitee cannot read activity');
select public.respond_to_invitation((select id from public.team_invitations), false);
select pg_temp.assert_true((select count(*) from public.teams) = 0, 'declined invitee no longer sees team');
select pg_temp.expect_error($$select public.invite_to_team((select id from t), 'x@example.org')$$, '42501');

-- Member cannot accept someone else's invite; accepts their own.
select pg_temp.as_user('c0000000-0000-4000-8000-00000000000c');
select pg_temp.expect_error($$select public.respond_to_invitation(
  (select id from public.team_invitations where email = 'admin@example.org'), true)$$, '42501');
select public.respond_to_invitation((select id from public.team_invitations where email = 'member@example.org'), true);
select pg_temp.assert_true(public.team_role((select id from t)) = 'member', 'member joined');
select pg_temp.expect_error($$select public.respond_to_invitation(
  (select id from public.team_invitations where email = 'member@example.org'), true)$$, '22023');
select pg_temp.expect_error($$select public.invite_to_team((select id from t), 'x@example.org')$$, '42501');
select pg_temp.expect_error($$select public.update_team((select id from t), 'Nope', '')$$, '42501');

select pg_temp.as_user('b0000000-0000-4000-8000-00000000000b');
select public.respond_to_invitation((select id from public.team_invitations where email = 'admin@example.org' and status = 'pending'), true);
select pg_temp.assert_true(public.team_role((select id from t)) = 'admin', 'admin joined');
-- Admins cannot invite admins, change roles, edit the team or remove other admins.
select pg_temp.expect_error($$select public.invite_to_team((select id from t), 'x@example.org', 'admin')$$, '42501');
select pg_temp.expect_error($$select public.set_member_role((select id from t), 'c0000000-0000-4000-8000-00000000000c', 'admin')$$, '42501');
select pg_temp.expect_error($$select public.remove_team_member((select id from t), 'a0000000-0000-4000-8000-00000000000a')$$, '22023');
select public.invite_to_team((select id from t), 'x@example.org');
select public.cancel_invitation((select id from public.team_invitations where email = 'x@example.org'));

-- Direct writes are blocked.
select pg_temp.expect_error($$insert into public.team_activity(team_id, action, summary) values ((select id from t), 'x', 'fake')$$, '42501');
select pg_temp.expect_error($$update public.team_members set role = 'owner'$$, '42501');

-- Submissions: member submits their process; the private flow comes along, the public flow does not.
select pg_temp.as_user('c0000000-0000-4000-8000-00000000000c');
select pg_temp.expect_error($$select public.submit_dataset_to_team((select id from t), 'f0000000-0000-4000-8000-000000000001')$$, '42501');
select public.submit_dataset_to_team((select id from t), 'f0000000-0000-4000-8000-000000000003', 'please review');
select pg_temp.assert_true((select count(*) from public.team_submission_items) = 2, 'root + private dependency snapshotted');
select pg_temp.expect_error($$select public.submit_dataset_to_team((select id from t), 'f0000000-0000-4000-8000-000000000003')$$, '23505');
select pg_temp.expect_error($$select public.review_submission((select id from public.team_submissions), true)$$, '42501');

-- Admin approves; snapshots land in team data.
select pg_temp.as_user('b0000000-0000-4000-8000-00000000000b');
select public.review_submission((select id from public.team_submissions), true, 'looks good');
select pg_temp.assert_true((select count(*) from public.team_datasets) = 2, 'approved items in team data');
select pg_temp.assert_true((select contributed_by from public.team_datasets where type = 'process')
  = 'c0000000-0000-4000-8000-00000000000c', 'contributor recorded');

-- Resubmitting a changed dataset updates the team copy to version 2.
select pg_temp.as_admin();
update public.datasets set name = 'Fabric weaving v2' where id = 'f0000000-0000-4000-8000-000000000003';
select pg_temp.as_user('c0000000-0000-4000-8000-00000000000c');
select public.submit_dataset_to_team((select id from t), 'f0000000-0000-4000-8000-000000000003');
select pg_temp.as_user('a0000000-0000-4000-8000-00000000000a');
select public.review_submission((select id from public.team_submissions where status = 'pending'), true);
select pg_temp.assert_true((select version from public.team_datasets where type = 'process') = 2, 'team copy versioned');
select pg_temp.assert_true((select count(*) from public.team_datasets) = 2, 'no duplicate team rows');

-- Reject and withdraw.
select pg_temp.as_user('c0000000-0000-4000-8000-00000000000c');
select public.submit_dataset_to_team((select id from t), 'f0000000-0000-4000-8000-000000000002');
select public.withdraw_submission((select id from public.team_submissions where status = 'pending'));
select public.submit_dataset_to_team((select id from t), 'f0000000-0000-4000-8000-000000000002');
select pg_temp.as_user('a0000000-0000-4000-8000-00000000000a');
select public.review_submission((select id from public.team_submissions where status = 'pending'), false, 'duplicate');

-- Owner manages roles, ownership, data and members.
select public.set_member_role((select id from t), 'c0000000-0000-4000-8000-00000000000c', 'admin');
select public.set_member_role((select id from t), 'c0000000-0000-4000-8000-00000000000c', 'member');
select pg_temp.expect_error($$select public.set_member_role((select id from t), auth.uid(), 'member')$$, '22023');
select pg_temp.expect_error($$select public.remove_team_member((select id from t), auth.uid())$$, '22023');
select public.update_team((select id from t), 'Apparel Lab 2', 'Updated');
select public.remove_team_dataset((select id from public.team_datasets where type = 'flow'));
select public.remove_team_member((select id from t), 'b0000000-0000-4000-8000-00000000000b');

-- Member leaves.
select pg_temp.as_user('c0000000-0000-4000-8000-00000000000c');
select public.remove_team_member((select id from t), auth.uid());
select pg_temp.assert_true((select count(*) from public.teams) = 0, 'former member no longer sees team');

-- Activity log covers every kind of change, with actor and time.
select pg_temp.as_user('a0000000-0000-4000-8000-00000000000a');
select pg_temp.assert_true((select array_agg(distinct action order by action) from public.team_activity) @> array[
  'team.created', 'team.updated', 'invitation.sent', 'invitation.accepted', 'invitation.declined',
  'invitation.cancelled', 'member.joined', 'member.role_changed', 'member.removed', 'member.left',
  'submission.created', 'submission.approved', 'submission.rejected', 'submission.withdrawn',
  'data.added', 'data.updated', 'data.removed'], 'all actions logged');
select pg_temp.assert_true(not exists (select 1 from public.team_activity where actor_id is null or created_at is null),
  'every entry has actor and time');
select pg_temp.assert_true((select actor_email from public.team_activity where action = 'member.left') = 'member@example.org',
  'leaver recorded as actor');

-- Transfer ownership, then delete team.
select pg_temp.as_admin();
insert into public.team_members(team_id, user_id, role, email)
values ((select id from t), 'b0000000-0000-4000-8000-00000000000b', 'member', 'admin@example.org');
select pg_temp.as_user('a0000000-0000-4000-8000-00000000000a');
select public.transfer_team_ownership((select id from t), 'b0000000-0000-4000-8000-00000000000b');
select pg_temp.assert_true(public.team_role((select id from t)) = 'admin', 'old owner became admin');
select pg_temp.expect_error($$select public.delete_team((select id from t))$$, '42501');
select pg_temp.as_user('b0000000-0000-4000-8000-00000000000b');
select public.delete_team((select id from t));
select pg_temp.as_admin();
select pg_temp.assert_true((select count(*) from public.team_activity) = 0, 'activity removed with team');

rollback;
\echo 'team_features.sql: all assertions passed'
