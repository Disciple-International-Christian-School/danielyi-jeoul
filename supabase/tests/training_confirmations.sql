-- Run after fixtures/seondo.sql, the original notice and November hybrid migrations,
-- fixtures/training_review.sql and pending/training_confirmations.sql in an isolated DB.
\set ON_ERROR_STOP on
begin;
insert into discipline.seondo_policy(starts_at) values ('2026-11-18 00:00+09');
insert into auth.users select ('10000000-0000-4000-8000-' || lpad(i::text,12,'0'))::uuid from generate_series(1,4) i;
insert into public.admins(user_id,is_active,role,discipline_scope,is_lead)
select id, true, case when right(id::text,1) = '4' then 'SASAENG' else 'SEONDO' end,
  case when right(id::text,1) = '2' then 'MIDDLE'::public.discipline_scope else 'ALL' end, right(id::text,1) = '1'
from auth.users;
insert into discipline.seondo_committee_recipients select id from auth.users where right(id::text,1) = '1';
insert into core.students select ('20000000-0000-4000-8000-' || lpad(i::text,12,'0'))::uuid from generate_series(1,4) i;
insert into public.students select right(id::text,1)::integer,id,case right(id::text,1) when '1' then 8 when '2' then 9 when '3' then 6 else 7 end,
  'Test ' || right(id::text,1), null from core.students;
insert into public.point_records(id,core_student_id,created_at,recorded_at,points,type,item)
select s.id*100 + n, s.core_student_id, (date '2026-11-30' + 7*n + time '09:00') at time zone 'Asia/Seoul',
  date '2026-11-30' + 7*n, 8, 'NEGATIVE','Test' from public.students s cross join generate_series(0,5) n
where s.grade in (8, 9) or (s.grade = 6 and n = 0);

-- In the new weeks, an elementary student qualifies by count alone with NET 0.
-- The same three valid penalties leave the grade 7 student ineligible.
insert into public.point_records(id,core_student_id,created_at,recorded_at,points,type,item)
select s.id * 1000 + n * 10 + k, s.core_student_id,
  (date '2026-11-30' + 7*n + time '10:00') at time zone 'Asia/Seoul',
  date '2026-11-30' + 7*n, case when k = 4 then 3 else 1 end,
  case when k = 4 then 'POSITIVE' else 'NEGATIVE' end, 'Synthetic count case'
from public.students s cross join generate_series(0,5) n cross join generate_series(1,4) k
where s.grade = 7 or (s.grade = 6 and n > 0);
select private.seondo_finalize('2026-12-31 23:59+09');
select set_config('test.today','2026-12-31',true);
create function pg_temp.expect_denied(statement text, reason text) returns void language plpgsql as $$
begin
  begin execute statement;
  exception when raise_exception then
    if position(reason in sqlerrm) > 0 then return; end if;
    raise;
  when insufficient_privilege then if reason = 'permission denied' then return; end if; raise;
  end;
  raise exception 'Expected rejection: %', statement;
end $$;
set local role anon;
select pg_temp.expect_denied('select public.seondo_training_review(null)', 'permission denied');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',true);
select pg_temp.expect_denied('select public.seondo_training_review(null)', '선도부');
select pg_temp.expect_denied($q$select public.seondo_set_training_confirmation('2026-12-07','20000000-0000-4000-8000-000000000001',true,0)$q$, '선도부');
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
do $$ declare report jsonb := public.seondo_training_review(null); begin
  assert report->>'week' = '2026-12-21' and jsonb_array_length(report->'students')=1;
  assert report->'students'->0->>'confirmed' = 'false';
  assert public.seondo_training_review('2026-11-30')->'students'->0->>'confirmed' = 'true';
  assert public.seondo_training_review('2026-11-30')->>'editable' = 'false';
end $$;
select pg_temp.expect_denied($q$select public.seondo_set_training_confirmation('2026-12-07','20000000-0000-4000-8000-000000000002',true,0)$q$,'담당 범위');
select pg_temp.expect_denied($q$select public.seondo_set_training_confirmation('2026-11-30','20000000-0000-4000-8000-000000000001',false,0)$q$,'기간');
select pg_temp.expect_denied($q$select public.seondo_close_training_month('2026-12-01')$q$,'선도부장');
select public.seondo_set_training_confirmation('2026-12-07','20000000-0000-4000-8000-000000000001',true,0);
select public.seondo_set_training_confirmation('2026-12-07','20000000-0000-4000-8000-000000000001',true,0);
select public.seondo_set_training_confirmation('2026-12-07','20000000-0000-4000-8000-000000000001',false,1);
select pg_temp.expect_denied($q$select public.seondo_set_training_confirmation('2026-12-07','20000000-0000-4000-8000-000000000001',true,0)$q$,'변경된 기록');
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
do $$ declare g6 jsonb; begin
  select row into g6 from jsonb_array_elements(public.seondo_training_review('2026-12-07')->'students') row
    where row->>'grade' = '6';
  assert g6->>'net' = '0' and g6->>'confirmed' = 'false';
  assert g6->'reasons' = '["주간 벌점 부여 3회 이상"]'::jsonb;
  assert not exists (
    select 1 from jsonb_array_elements(public.seondo_training_review('2026-12-07')->'students') row
    where row->>'grade' = '7'
  );
end $$;
select public.seondo_set_training_confirmation('2026-12-07','20000000-0000-4000-8000-000000000003',true,0);
select public.seondo_set_training_confirmation('2026-12-07','20000000-0000-4000-8000-000000000003',false,1);
select pg_temp.expect_denied($q$select public.seondo_close_training_month('2026-12-01')$q$,'마지막 주');
reset role;
do $$ begin
  assert not exists (select from discipline.seondo_closures where kind='MONTHLY' and period_start='2026-12-01');
  assert (select count(*)=2 from discipline.audit_logs where entity_type='seondo_weekly_training' and actor_user_id = '10000000-0000-4000-8000-000000000002');
  assert (select physical_training_weeks=1 from public.v_student_summary where grade=8);
  assert (select not is_confirmed from discipline.seondo_weekly_training where grade=6 and week_start='2026-12-07');
  assert (select physical_training_weeks=1 from public.v_student_summary where grade=6);
end $$;
select set_config('test.today','2027-01-04',true);
-- A missing Sunday snapshot still prevents closing, even after the review date.
select pg_temp.expect_denied($q$select public.seondo_close_training_month('2026-12-01')$q$,'마지막 주');
select private.seondo_finalize('2027-01-04 08:00+09');
set local role authenticated;
do $$ declare report jsonb := public.seondo_training_review(null); begin
  assert report->>'week'='2026-12-28' and report->>'month'='2026-12-01' and (report->>'can_close')::boolean;
end $$;
-- G8 and G6 get exactly three confirmations (including the legacy Nov 30 Sunday-based week);
-- G9 gets two and the cancellation must contribute zero.
select public.seondo_set_training_confirmation(w, s.id,true,0)
from (values ('2026-12-14'::date),('2026-12-28'::date)) weeks(w)
cross join (values ('20000000-0000-4000-8000-000000000001'::uuid),('20000000-0000-4000-8000-000000000003'::uuid)) s(id);
select public.seondo_set_training_confirmation('2026-12-14','20000000-0000-4000-8000-000000000002',true,0);
select public.seondo_close_training_month('2026-12-01');
select public.seondo_close_training_month('2026-12-01');
select pg_temp.expect_denied($q$select public.seondo_set_training_confirmation('2026-12-28','20000000-0000-4000-8000-000000000001',false,1)$q$,'기간');
do $$ declare report jsonb := public.get_seondo_settlements('MONTHLY','2026-12-01'); begin
  assert jsonb_array_length(report->'students')=1 and report->'students'->0->>'grade'='8' and report->'students'->0->>'count'='3';
  assert public.seondo_training_review(null)->>'editable'='false';
  assert (select count(*)=2 from jsonb_array_elements(public.get_seondo_settlements('WEEKLY','2026-12-28')->'students') t where (t->>'confirmed')::boolean);
end $$;
reset role;
select private.seondo_finalize('2027-01-11 08:00+09');
do $$ begin
  assert public.seondo_training_review(null)->>'month' = '2027-01-01';
  assert not exists (select from discipline.seondo_weekly_training where week_start='2027-01-04' and is_confirmed);
  assert (select count(*)=1 from discipline.seondo_committee_inbox where month_start='2026-12-01');
  assert (select count(*)=1 from discipline.audit_logs where entity_type='seondo_training_month');
end $$;
rollback;
