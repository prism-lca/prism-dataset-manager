-- Collaboration extras: review rules, notifications, invite links, claims,
-- tags, copying team data and member cleanup. Run after team_features.sql's
-- prerequisites (bootstrap, seed, 202609160001, 202610100001, 202612180002).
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
  begin execute command;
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

alter table auth.users add column if not exists email text;
grant select on auth.users to authenticated;
insert into auth.users(id, email) values
 ('a1000000-0000-4000-8000-00000000000a', 'owner2@example.org'),
 ('b1000000-0000-4000-8000-00000000000b', 'admin2@example.org'),
 ('c1000000-0000-4000-8000-00000000000c', 'member2@example.org'),
 ('d1000000-0000-4000-8000-00000000000d', 'linker@example.org');

insert into public.datasets(id, type, name, payload, visibility, created_by) values
 ('e1000000-0000-4000-8000-000000000001', 'flow', 'Public water', '{}', 'public', null);
insert into public.datasets(id, type, name, payload, visibility, created_by) values
 ('e1000000-0000-4000-8000-000000000002', 'flow', 'Yarn', '{}', 'private', 'c1000000-0000-4000-8000-00000000000c'),
 ('e1000000-0000-4000-8000-000000000003', 'process', 'Spinning',
  '{"x":[{"referenceToFlowDataSet":{"refObjectId":"e1000000-0000-4000-8000-000000000002"}},{"referenceToFlowDataSet":{"refObjectId":"e1000000-0000-4000-8000-000000000001"}}]}',
  'private', 'c1000000-0000-4000-8000-00000000000c');
set constraints all immediate;

-- Team with an admin and a member (via invitation and via link).
select pg_temp.as_user('a1000000-0000-4000-8000-00000000000a');
create temp table t as select (public.create_team('Collab', '')).id as id;
grant select on t to authenticated;
select public.invite_to_team((select id from t), 'admin2@example.org', 'admin');
select public.invite_to_team((select id from t), 'member2@example.org');

select pg_temp.as_user('b1000000-0000-4000-8000-00000000000b');
select pg_temp.assert_true((select count(*) from public.notifications where kind = 'invitation') = 1, 'invitee notified');
select public.respond_to_invitation((select id from public.team_invitations where email = 'admin2@example.org'), true);
select pg_temp.as_user('c1000000-0000-4000-8000-00000000000c');
select public.respond_to_invitation((select id from public.team_invitations where email = 'member2@example.org'), true);

-- Owner sees join notifications and can mark them read.
select pg_temp.as_user('a1000000-0000-4000-8000-00000000000a');
select pg_temp.assert_true((select count(*) from public.notifications where kind = 'member.joined') = 2, 'owner notified of joins');
select public.mark_notifications_read();
select pg_temp.assert_true(not exists (select 1 from public.notifications where read_at is null), 'all read');
select pg_temp.expect_error($$update public.notifications set read_at = null$$, '42501');

-- Profiles: names visible to teammates only; email sync after an Auth change.
select pg_temp.as_user('c1000000-0000-4000-8000-00000000000c');
select pg_temp.expect_error($$select public.update_my_profile('Liam', ' ')$$, '22023');
select public.update_my_profile(' Liam ', 'Ortiz');
select pg_temp.as_user('b1000000-0000-4000-8000-00000000000b');
select pg_temp.assert_true((select first_name || ' ' || last_name from public.profiles
  where user_id = 'c1000000-0000-4000-8000-00000000000c') = 'Liam Ortiz', 'teammate sees name');
select pg_temp.expect_error($$insert into public.profiles(user_id) values (auth.uid())$$, '42501');
select pg_temp.as_user('d1000000-0000-4000-8000-00000000000d');
select pg_temp.assert_true((select count(*) from public.profiles) = 0, 'non-teammates cannot see names');
select pg_temp.as_admin();
update auth.users set email = 'liam.new@example.org' where id = 'c1000000-0000-4000-8000-00000000000c';
select pg_temp.as_user('c1000000-0000-4000-8000-00000000000c');
select public.sync_my_member_email();
select pg_temp.assert_true((select email from public.team_members where user_id = auth.uid()) = 'liam.new@example.org', 'member email synced');
select pg_temp.as_admin();
update auth.users set email = 'member2@example.org' where id = 'c1000000-0000-4000-8000-00000000000c';
select pg_temp.as_user('c1000000-0000-4000-8000-00000000000c');
select public.sync_my_member_email();

-- Invite links.
select pg_temp.as_user('b1000000-0000-4000-8000-00000000000b');
select pg_temp.expect_error($$select public.create_invite_link((select id from t), 'admin', 7)$$, '42501');
create temp table l as select (public.create_invite_link((select id from t), 'member', 7)).code as code;
grant select on l to authenticated;
select pg_temp.as_user('d1000000-0000-4000-8000-00000000000d');
select pg_temp.assert_true((select count(*) from public.team_invite_links) = 0, 'outsiders cannot list links');
select pg_temp.assert_true((select name from public.invite_link_preview((select code from l))) = 'Collab', 'preview works');
select pg_temp.assert_true((select count(*) from public.invite_link_preview('WRONG')) = 0, 'bad code reveals nothing');
select pg_temp.assert_true(public.join_team_with_link(lower((select code from l))) = (select id from t), 'joined with link');
select pg_temp.assert_true(public.team_role((select id from t)) = 'member', 'link role applied');
select pg_temp.as_user('a1000000-0000-4000-8000-00000000000a');
select public.disable_invite_link((select id from t));
select pg_temp.as_user('d1000000-0000-4000-8000-00000000000d');
select public.remove_team_member((select id from t), auth.uid());
select pg_temp.expect_error($$select public.join_team_with_link((select code from l))$$, '22023');

-- Review rules: 2 approvals, members may review, nobody reviews their own.
select pg_temp.as_user('b1000000-0000-4000-8000-00000000000b');
select pg_temp.expect_error($$select public.set_team_review_rules((select id from t), 2, true)$$, '42501');
select pg_temp.as_user('a1000000-0000-4000-8000-00000000000a');
select public.set_team_review_rules((select id from t), 2, false);

select pg_temp.as_user('c1000000-0000-4000-8000-00000000000c');
select public.submit_dataset_to_team((select id from t), 'e1000000-0000-4000-8000-000000000003', 'v1', array[' Jacket ', 'Jacket', '']);
select pg_temp.assert_true((select tags from public.team_submissions) = array['Jacket'], 'tags cleaned');
select pg_temp.expect_error($$select public.review_submission((select id from public.team_submissions), true)$$, '42501');

select pg_temp.as_user('b1000000-0000-4000-8000-00000000000b');
select pg_temp.assert_true((select count(*) from public.notifications where kind = 'submission.created') = 1, 'reviewer notified');
select pg_temp.assert_true(public.review_submission((select id from public.team_submissions), true) = 'approval_recorded', 'first approval recorded');
select pg_temp.assert_true((select count(*) from public.team_datasets) = 0, 'not merged after 1 of 2');
select pg_temp.as_user('a1000000-0000-4000-8000-00000000000a');
select pg_temp.assert_true(public.review_submission((select id from public.team_submissions), true) = 'approved', 'second approval merges');
select pg_temp.assert_true((select count(*) from public.team_datasets) = 2, 'process + private flow merged');
select pg_temp.assert_true((select tags from public.team_datasets where type = 'process') = array['Jacket'], 'tags carried to team data');

select pg_temp.as_user('c1000000-0000-4000-8000-00000000000c');
select pg_temp.assert_true((select count(*) from public.notifications where kind in ('submission.approval', 'submission.approved')) = 2, 'submitter notified of each approval');

-- Claims.
select public.claim_team_dataset((select id from public.team_datasets where type = 'process'));
select pg_temp.as_user('b1000000-0000-4000-8000-00000000000b');
select pg_temp.expect_error($$select public.claim_team_dataset((select id from public.team_datasets where type = 'process'))$$, '23505');
select public.release_team_dataset((select id from public.team_datasets where type = 'process'));
select pg_temp.as_user('c1000000-0000-4000-8000-00000000000c');
select pg_temp.assert_true((select count(*) from public.notifications where kind = 'data.released') = 1, 'claimer notified of forced release');
select public.claim_team_dataset((select id from public.team_datasets where type = 'process'));

-- Tags: contributor or manager only.
select public.set_team_dataset_tags((select id from public.team_datasets where type = 'process'), array['Jacket', 'Cotton']);
select pg_temp.as_admin();
insert into public.team_members(team_id, user_id, role, email) values ((select id from t), 'd1000000-0000-4000-8000-00000000000d', 'member', 'linker@example.org');
select pg_temp.as_user('d1000000-0000-4000-8000-00000000000d');
select pg_temp.expect_error($$select public.set_team_dataset_tags((select id from public.team_datasets where type = 'process'), array['x'])$$, '42501');

-- Copy to My Data: new private copies with remapped links; public link kept.
set constraints all deferred;
create temp table c as select public.copy_team_dataset_to_mine((select id from public.team_datasets where type = 'process')) as id;
set constraints all immediate;
select pg_temp.assert_true((select count(*) from public.datasets where created_by = auth.uid()) = 2, 'process and flow copied');
select pg_temp.assert_true((select created_by from public.datasets where id = (select id from c)) = auth.uid(), 'copy owned by caller');
select pg_temp.assert_true((select count(*) from public.dataset_references r join public.datasets d on d.id = r.target_dataset_id
  where r.source_dataset_id = (select id from c) and (d.created_by = auth.uid() or d.visibility = 'public')) = 2, 'links point to own copy and public flow');
select public.log_team_export((select id from t), 2, 'json');

-- Removing a member withdraws their pending work and releases claims.
select pg_temp.as_user('c1000000-0000-4000-8000-00000000000c');
select public.submit_dataset_to_team((select id from t), 'e1000000-0000-4000-8000-000000000002');
select pg_temp.as_user('a1000000-0000-4000-8000-00000000000a');
select public.remove_team_member((select id from t), 'c1000000-0000-4000-8000-00000000000c');
select pg_temp.assert_true(not exists (select 1 from public.team_submissions where status = 'pending'), 'pending work withdrawn');
select pg_temp.assert_true(not exists (select 1 from public.team_datasets where claimed_by is not null), 'claims released');

select pg_temp.assert_true((select array_agg(distinct action order by action) from public.team_activity) @> array[
  'team.rules', 'invitation.link', 'submission.approval', 'data.claimed', 'data.released', 'data.tagged', 'data.copied', 'data.exported'],
  'collaboration actions logged');

-- Deleting the team notifies the remaining members.
select public.delete_team((select id from t));
select pg_temp.as_user('b1000000-0000-4000-8000-00000000000b');
select pg_temp.assert_true(exists (select 1 from public.notifications where kind = 'team.deleted'), 'members told about deletion');

rollback;
\echo 'team_features_collab.sql: all assertions passed'
