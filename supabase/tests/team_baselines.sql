-- Team baseline and version history acceptance. Run in a disposable local
-- PostgreSQL DB after bootstrap.sql, seed.sql and all migrations.
-- All test writes are rolled back.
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
    set constraints all immediate;
  exception when others then
    if SQLSTATE <> expected_state then
      raise exception 'Expected %, got %: %', expected_state, SQLSTATE, SQLERRM;
    end if;
    caught := true;
  end;
  if not caught then raise exception 'Expected % for %', expected_state, command; end if;
end $$;
create function pg_temp.act_as(user_id text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', user_id, true);
end $$;

-- Owner, member, outsider.
insert into auth.users(id, email) values
 ('a1000000-0000-4000-8000-000000000001', 'owner@example.test'),
 ('b1000000-0000-4000-8000-000000000001', 'member@example.test'),
 ('c1000000-0000-4000-8000-000000000001', 'outsider@example.test');
insert into public.datasets(id,type,name,payload,visibility) values
 ('e1000000-0000-4000-8000-000000000001','flow','Shared public flow','{}','public');

set local role authenticated;
select pg_temp.act_as('a1000000-0000-4000-8000-000000000001');
create temporary table t(id uuid) on commit drop;
grant all on t to authenticated;
insert into t select id from public.create_team('Textiles', 'Shared baseline');
select pg_temp.assert_true(public.is_team_owner((select id from t)), 'creator owns team');
select public.add_team_member((select id from t), 'MEMBER@example.test');
select pg_temp.expect_error(format($c$select public.add_team_member(%L, 'nobody@example.test')$c$,
  (select id from t)), 'P0002');
select pg_temp.assert_true((select count(*) = 2 from public.list_team_members((select id from t))),
  'owner sees both members');

-- Member drafts a private flow, then proposes it for the baseline.
select pg_temp.act_as('b1000000-0000-4000-8000-000000000001');
select pg_temp.expect_error(format($c$select public.add_team_member(%L, 'outsider@example.test')$c$,
  (select id from t)), '42501');
insert into public.datasets(id,type,name,payload) values
 ('b1000000-0000-4000-8000-000000000010','flow','Cotton fibre',
  '{"refs":[{"referenceToFlowPropertyDataSet":null}],"v":1}');
select pg_temp.expect_error($c$update public.datasets set team_id = (select id from t)
  where id = 'b1000000-0000-4000-8000-000000000010'$c$, '42501');
create temporary table req(id uuid) on commit drop;
grant all on req to authenticated;
insert into req select id from public.submit_dataset_change((select id from t),
  'b1000000-0000-4000-8000-000000000010', 'add', p_message => 'Please adopt');
select pg_temp.expect_error(format($c$select public.review_dataset_change(%L, true)$c$,
  (select id from req)), '42501');

-- Outsider sees nothing of the team.
select pg_temp.act_as('c1000000-0000-4000-8000-000000000001');
select pg_temp.assert_true((select count(*) = 0 from public.teams), 'outsider cannot see team');
select pg_temp.assert_true((select count(*) = 0 from public.dataset_change_requests), 'outsider cannot see requests');
select pg_temp.expect_error(format($c$select * from public.list_team_members(%L)$c$, (select id from t)), '42501');

-- Owner approves: dataset joins the baseline as version 1.
select pg_temp.act_as('a1000000-0000-4000-8000-000000000001');
select public.review_dataset_change((select id from req), true, 'Looks good');
select pg_temp.assert_true((select visibility = 'team' and team_version = 1
  and created_by = 'b1000000-0000-4000-8000-000000000001'
  from public.datasets where id = 'b1000000-0000-4000-8000-000000000010'), 'joined baseline at v1');
select pg_temp.assert_true((select count(*) = 1 from public.dataset_versions
  where dataset_id = 'b1000000-0000-4000-8000-000000000010'), 'v1 stored');

-- Nobody edits or deletes baseline rows directly, not even the creator.
select pg_temp.act_as('b1000000-0000-4000-8000-000000000001');
update public.datasets set name = 'Overwrite' where id = 'b1000000-0000-4000-8000-000000000010';
delete from public.datasets where id = 'b1000000-0000-4000-8000-000000000010';
select pg_temp.assert_true((select name = 'Cotton fibre' from public.datasets
  where id = 'b1000000-0000-4000-8000-000000000010'), 'direct overwrite has no effect');
select pg_temp.expect_error($c$insert into public.dataset_versions(dataset_id,team_id,version,name,payload,approved_by)
  values ('b1000000-0000-4000-8000-000000000010', (select id from t), 9, 'x', '{}',
  'b1000000-0000-4000-8000-000000000001')$c$, '42501');
select pg_temp.expect_error($c$delete from public.dataset_versions$c$, '42501');

-- Two members edit from v1. The first approval wins; the stale one is refused.
create temporary table edits(label text, id uuid) on commit drop;
grant all on edits to authenticated;
insert into edits select 'member', id from public.submit_dataset_change((select id from t),
  'b1000000-0000-4000-8000-000000000010', 'edit', 1, 'Cotton fibre, organic', null,
  '{"v":2,"source":{"referenceToDataSource":null},"uses":{"referenceToFlowDataSet":{"refObjectId":"e1000000-0000-4000-8000-000000000001"}}}');
select pg_temp.act_as('a1000000-0000-4000-8000-000000000001');
insert into edits select 'owner', id from public.submit_dataset_change((select id from t),
  'b1000000-0000-4000-8000-000000000010', 'edit', 1, 'Cotton fibre (owner)', null, '{"v":3}');
select public.review_dataset_change((select id from edits where label = 'member'), true);
select pg_temp.expect_error(format($c$select public.review_dataset_change(%L, true)$c$,
  (select id from edits where label = 'owner')), '40001');
select pg_temp.expect_error(format($c$select public.submit_dataset_change(%L,
  'b1000000-0000-4000-8000-000000000010','edit',1,'Stale',null,'{}')$c$, (select id from t)), '40001');
select public.review_dataset_change((select id from edits where label = 'owner'), false, 'Superseded');
select pg_temp.assert_true((select team_version = 2 and payload ->> 'v' = '2'
  from public.datasets where id = 'b1000000-0000-4000-8000-000000000010'), 'v2 applied');
select pg_temp.assert_true((select count(*) = 1 from public.dataset_references
  where source_dataset_id = 'b1000000-0000-4000-8000-000000000010'), 'approved edit syncs references');

-- Restore v1: history grows, nothing is lost.
select public.restore_dataset_version('b1000000-0000-4000-8000-000000000010', 1);
select pg_temp.assert_true((select team_version = 3 and name = 'Cotton fibre' and payload ->> 'v' = '1'
  from public.datasets where id = 'b1000000-0000-4000-8000-000000000010'), 'restored content');
select pg_temp.assert_true((select array_agg(version order by version) = '{1,2,3}'
  and bool_or(restored_from_version = 1) from public.dataset_versions
  where dataset_id = 'b1000000-0000-4000-8000-000000000010'), 'restore adds v3');

-- Members cannot restore.
select pg_temp.act_as('b1000000-0000-4000-8000-000000000001');
select pg_temp.expect_error($c$select public.restore_dataset_version('b1000000-0000-4000-8000-000000000010', 2)$c$, '42501');

-- A baseline dataset cannot reference someone's private dataset.
insert into public.datasets(id,type,name,payload) values
 ('b1000000-0000-4000-8000-000000000011','flow','Private draft','{}');
insert into edits select 'private-ref', id from public.submit_dataset_change((select id from t),
  'b1000000-0000-4000-8000-000000000010', 'edit', 3, 'Bad', null,
  '{"x":{"referenceToFlowDataSet":{"refObjectId":"b1000000-0000-4000-8000-000000000011"}}}');
select pg_temp.act_as('a1000000-0000-4000-8000-000000000001');
select pg_temp.expect_error(format($c$select public.review_dataset_change(%L, true)$c$,
  (select id from edits where label = 'private-ref')), '23503');

-- A member's private dataset may reference the baseline; that blocks removal.
select pg_temp.act_as('b1000000-0000-4000-8000-000000000001');
insert into public.datasets(id,type,name,payload) values
 ('b1000000-0000-4000-8000-000000000012','process','Uses baseline',
  '{"e":{"referenceToFlowDataSet":{"refObjectId":"b1000000-0000-4000-8000-000000000010"}}}');
set constraints all immediate;
set constraints all deferred;
select pg_temp.act_as('a1000000-0000-4000-8000-000000000001');
select pg_temp.expect_error(format($c$select public.remove_team_member(%L,
  'b1000000-0000-4000-8000-000000000001')$c$, (select id from t)), '23503');
select pg_temp.expect_error(format($c$select public.remove_team_member(%L,
  'a1000000-0000-4000-8000-000000000001')$c$, (select id from t)), '22023');

-- An outsider's private dataset cannot reference team data.
select pg_temp.act_as('c1000000-0000-4000-8000-000000000001');
select pg_temp.expect_error($c$insert into public.datasets(type,name,payload) values ('process','Outsider',
  '{"e":{"referenceToFlowDataSet":{"refObjectId":"b1000000-0000-4000-8000-000000000010"}}}')$c$, '23503');

rollback;
\echo Team baseline acceptance passed.
