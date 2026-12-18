-- Team submission acceptance. Local PostgreSQL only: run after bootstrap.sql,
-- seed.sql and the migrations through 202612180001_team_submissions.sql.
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
  exception when others then
    if SQLSTATE <> expected_state then
      raise exception 'Expected %, got %: %', expected_state, SQLSTATE, SQLERRM;
    end if;
    caught := true;
  end;
  if not caught then raise exception 'Expected % for %', expected_state, command; end if;
end $$;
grant execute on function pg_temp.assert_true(boolean, text), pg_temp.expect_error(text, text)
  to authenticated, anon;

-- A owns the team, B joins it, C is an outsider.
insert into auth.users values
 ('a1000000-0000-4000-8000-000000000001'),
 ('b1000000-0000-4000-8000-000000000001'),
 ('c1000000-0000-4000-8000-000000000001');
insert into public.datasets(id, type, name, description, payload, created_by, visibility) values
 ('da000000-0000-4000-8000-000000000001', 'flow', 'A steel flow', 'mine',
  '{"flowInformation":{"note":"v1"}}', 'a1000000-0000-4000-8000-000000000001', 'private'),
 ('dc000000-0000-4000-8000-000000000001', 'flow', 'C flow', null,
  '{}', 'c1000000-0000-4000-8000-000000000001', 'private'),
 ('d0000000-0000-4000-8000-00000000000f', 'flow', 'Open flow', null, '{}', null, 'public');

-- Nobody can write the tables directly.
set local role authenticated;
set local "request.jwt.claim.sub" = 'a1000000-0000-4000-8000-000000000001';
set local "request.jwt.claims" = '{"email":"a@example.org"}';
select pg_temp.expect_error($c$insert into public.teams(name, created_by)
  values ('Direct', 'a1000000-0000-4000-8000-000000000001')$c$, '42501');
select pg_temp.expect_error($c$select public.create_team('   ')$c$, '22023');

select id as team_id, join_code from public.create_team('  Green Lab ') \gset
select pg_temp.assert_true((select name = 'Green Lab' from public.teams where id = :'team_id'),
  'team name is trimmed');
select pg_temp.assert_true((select role = 'owner' and display_name = 'a@example.org'
  from public.team_members where team_id = :'team_id'), 'creator becomes owner');

-- Outsiders cannot see the team, its code or its submissions.
set local "request.jwt.claim.sub" = 'c1000000-0000-4000-8000-000000000001';
select pg_temp.assert_true((select count(*) = 0 from public.teams), 'outsider sees no teams');
select pg_temp.expect_error(format($c$select public.submit_dataset(%L, %L, 'hi')$c$,
  :'team_id', 'dc000000-0000-4000-8000-000000000001'), '42501');

-- B joins with the code (any case, extra spaces); joining twice is harmless.
set local "request.jwt.claim.sub" = 'b1000000-0000-4000-8000-000000000001';
set local "request.jwt.claims" = '{"email":"b@example.org"}';
select pg_temp.expect_error($c$select public.join_team('NOPE0000')$c$, 'P0002');
select public.join_team(' ' || lower(:'join_code') || ' ');
select public.join_team(:'join_code');
select pg_temp.assert_true((select count(*) = 2 from public.team_members where team_id = :'team_id'),
  'member sees both teammates');

-- B cannot submit A's dataset or an Open Data dataset.
select pg_temp.expect_error(format($c$select public.submit_dataset(%L, %L, 'hi')$c$,
  :'team_id', 'da000000-0000-4000-8000-000000000001'), '42501');
select pg_temp.expect_error(format($c$select public.submit_dataset(%L, %L, 'hi')$c$,
  :'team_id', 'd0000000-0000-4000-8000-00000000000f'), '42501');

-- A submits a snapshot of their own dataset.
set local "request.jwt.claim.sub" = 'a1000000-0000-4000-8000-000000000001';
select pg_temp.expect_error(format($c$select public.submit_dataset(%L, %L, '  ')$c$,
  :'team_id', 'da000000-0000-4000-8000-000000000001'), '22023');
select id as submission_id from public.submit_dataset(:'team_id',
  'da000000-0000-4000-8000-000000000001', ' Added steel flow ') \gset
select pg_temp.assert_true((select status = 'open' and message = 'Added steel flow'
  and name = 'A steel flow' and payload -> 'flowInformation' ->> 'note' = 'v1'
  and submitted_by = 'a1000000-0000-4000-8000-000000000001'
  from public.team_submissions where id = :'submission_id'), 'snapshot copied');
select pg_temp.expect_error(format($c$select public.submit_dataset(%L, %L, 'again')$c$,
  :'team_id', 'da000000-0000-4000-8000-000000000001'), '23505');

-- Editing My Data afterward leaves the snapshot unchanged.
update public.datasets set payload = '{"flowInformation":{"note":"v2"}}'
  where id = 'da000000-0000-4000-8000-000000000001';
select pg_temp.assert_true((select payload -> 'flowInformation' ->> 'note' = 'v1'
  from public.team_submissions where id = :'submission_id'), 'snapshot is frozen');

-- Teammates can read it but not withdraw it; outsiders cannot read it.
set local "request.jwt.claim.sub" = 'b1000000-0000-4000-8000-000000000001';
select pg_temp.assert_true((select count(*) = 1 from public.team_submissions), 'teammate reads submission');
select pg_temp.expect_error(format($c$select public.withdraw_submission(%L)$c$, :'submission_id'), '42501');
select pg_temp.expect_error(format($c$update public.team_submissions set status = 'merged'
  where id = %L$c$, :'submission_id'), '42501');
set local "request.jwt.claim.sub" = 'c1000000-0000-4000-8000-000000000001';
select pg_temp.assert_true((select count(*) = 0 from public.team_submissions), 'outsider reads nothing');

-- A withdraws, then may submit the updated version again.
set local "request.jwt.claim.sub" = 'a1000000-0000-4000-8000-000000000001';
select public.withdraw_submission(:'submission_id');
select pg_temp.assert_true((select status = 'withdrawn' and closed_at is not null
  from public.team_submissions where id = :'submission_id'), 'withdrawn');
select pg_temp.expect_error(format($c$select public.withdraw_submission(%L)$c$, :'submission_id'), '42501');
select pg_temp.assert_true((select payload -> 'flowInformation' ->> 'note' = 'v2'
  from public.submit_dataset(:'team_id', 'da000000-0000-4000-8000-000000000001', 'Updated')),
  'resubmission takes a new snapshot');

-- Deleting the source dataset keeps the submission.
delete from public.datasets where id = 'da000000-0000-4000-8000-000000000001';
select pg_temp.assert_true((select count(*) = 2 and bool_and(source_dataset_id is null)
  from public.team_submissions), 'submissions survive source deletion');

-- Signed-out visitors cannot use any of it.
set local role anon;
set local "request.jwt.claim.sub" = '';
select pg_temp.expect_error($c$select * from public.team_submissions$c$, '42501');
select pg_temp.expect_error($c$select public.create_team('x')$c$, '42501');

reset role;
rollback;
\echo Team submission checks passed.
