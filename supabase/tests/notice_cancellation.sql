-- Disposable CI only. Run with the replay migration installed inside a rollback transaction.
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000100',true);
select set_config('test.role','lead',true);
select set_config('test.today','2026-11-30',true);
select set_config('test.scope','ALL',true);
insert into auth.users values ('00000000-0000-4000-8000-000000000100');
insert into public.admins values ('00000000-0000-4000-8000-000000000100',true,'SEONDO');
insert into core.students(id)
select ('00000000-0000-4000-8000-00000000000'||n)::uuid from generate_series(1,5) n;
insert into public.students(id,core_student_id,grade,name,homeroom)
select n,('00000000-0000-4000-8000-00000000000'||n)::uuid,8,'Fixture '||n,'Synthetic'
from generate_series(1,5) n;
insert into discipline.seondo_policy(starts_at) values ('2026-11-18 00:00+09');

-- Two identical groups. Cancel the earlier entry for student 1 and later for 2.
-- Merit arrives after both but before the cutoff. Another credit at cutoff stays out.
insert into public.point_records(id,core_student_id,recorded_at,created_at,points,type,item)
select s.id*100+x.k,s.core_student_id,x.day::date,x.stamp::timestamptz,
  case when x.k=3 and s.id=2 then 2 else x.points end,x.kind,x.label
from public.students s cross join (values
  (1,'2026-11-30','2026-11-27 16:30+09',2,'NEGATIVE','Group'),
  (2,'2026-11-30','2026-11-30 08:00+09',2,'NEGATIVE','Group'),
  (3,'2026-11-30','2026-11-30 08:45+09',3,'POSITIVE','Credit'),
  (4,'2026-12-01','2026-11-30 16:00+09',2,'NEGATIVE','Group')
) as x(k,day,stamp,points,kind,label);
insert into public.point_records(id,core_student_id,recorded_at,created_at,points,type,item)
select 205,core_student_id,'2026-11-30','2026-11-30 09:00+09',1,'POSITIVE','At cutoff'
from public.students where id=2;
insert into public.reflection_records(id,point_record_id,due_at,submission_deadline)
select id,id,now()+interval '1 day',recorded_at from public.point_records where type='NEGATIVE';

-- Before cutoff, no frozen rows to repair.
update public.point_records set deleted_at=now() where id=501;
select private.seondo_notice_action_at(false,'2026-11-30 09:00+09');
select private.seondo_notice_action_at(true,'2026-11-30 09:01+09');

do $$
declare
  saved jsonb;
  snap jsonb;
  n int;
begin
  if has_function_privilege('authenticated','private.seondo_cancellation_plan(bigint,uuid)','EXECUTE')
    or has_table_privilege('authenticated','discipline.seondo_cancellation_history','SELECT')
    or has_function_privilege('authenticated','private.lock_seondo_cancellation()','EXECUTE') then
    raise exception 'Internal replay or audit data exposed';
  end if;
  if exists(select from discipline.seondo_cancellation_history)
    or exists(select from discipline.seondo_notice_entries where reflection_id=501)
    or (select pages from discipline.seondo_notice_entries where reflection_id=102) is distinct from 1 then
    raise exception 'Pre-cutoff cancellation or initial allocation failed';
  end if;
  perform set_config('test.scope','HIGH',true);
  begin
    update public.point_records set deleted_at=now() where id=101;
    raise exception 'Out-of-scope correction accepted';
  exception when raise_exception then
    if sqlerrm not like '마감 이력%' then raise; end if;
  end;
  if exists(select from public.point_records where id=101 and deleted_at is not null)
    or exists(select from discipline.seondo_cancellation_history) then
    raise exception 'Out-of-scope correction changed the ledger';
  end if;
  perform set_config('test.scope','MIDDLE',true);
  begin
    update public.point_records set item='Changed',deleted_at=now() where id=101;
    raise exception 'Mutated source accepted';
  exception when raise_exception then
    if sqlerrm not like '마감 이력%' then raise; end if;
  end;
  begin
    update public.reflection_records set deadline_change_reason='Reviewed' where id=102;
    update public.point_records set deleted_at=now() where id=101;
    raise exception 'Changed deadline accepted';
  exception when raise_exception then
    if sqlerrm not like '제출 완료%' then raise; end if;
  end;
  begin
    update discipline.seondo_notice_entries set core_student_id=(select core_student_id from public.students where id=5)
      where reflection_id=101;
    update public.point_records set deleted_at=now() where id=101;
    raise exception 'Mismatched student accepted';
  exception when raise_exception then
    if sqlerrm not like '원본 벌점%' and sqlerrm not like 'Cannot reproduce%' then raise; end if;
  end;
  update public.point_records set deleted_at=now() where id in (101,202);
  if private.seondo_merit_allocated(103)<>2 or private.seondo_merit_allocated(203)<>2
    or exists(select from discipline.seondo_merit_allocations where reflection_id in (101,202))
    or (select pages from discipline.seondo_notice_entries where reflection_id=102) is distinct from 0
    or not exists(select from discipline.seondo_cancellation_history
      where reflection_id=102 and source='AUTO' and actor=auth.uid() and old_pages=1 and new_pages=0
        and old_allocations='{"103":1}' and new_allocations='{"103":2}') then
    raise exception 'Wrong credit restoration or incomplete audit';
  end if;
  snap:=public.get_seondo_notice('2026-11-30');
  if exists(select from jsonb_array_elements((snap->'entries')||(snap->'live_entries')) entry
    where (entry->>'reflection_id')::integer in (101,102,201,202)) then
    raise exception 'Print or live revived a cancelled or fully offset record';
  end if;
  select count(*) into n from discipline.seondo_cancellation_history;
  update public.point_records set deleted_at=now() where id=101;
  if (select count(*) from discipline.seondo_cancellation_history)<>n then
    raise exception 'A retry restored credits twice';
  end if;

  -- Submissions and expired deadlines need manual review. Reject atomically.
  update public.reflection_records set submitted=true,submitted_at=now() where id=302;
  update public.reflection_records set due_at=now()-interval '1 minute' where id=402;
  for n in 3..4 loop
    begin
      update public.point_records set deleted_at=now() where id=n*100+1;
      raise exception 'Unsafe correction accepted';
    exception when raise_exception then
      if sqlerrm not like '제출 완료%' then raise; end if;
    end;
  end loop;
  if exists(select from public.point_records where id in (301,401) and deleted_at is not null)
    or exists(select from discipline.seondo_cancellation_history where reflection_id>=300)
    or private.seondo_merit_allocated(303)<>3 or not (select submitted from public.reflection_records where id=302) then
    raise exception 'Correction was partially applied';
  end if;
  -- Cancel the other student 2 row. The earlier cancellation must not consume credit again.
  update public.point_records set deleted_at=now() where id=201;
  if private.seondo_merit_allocated(203)<>0 then raise exception 'Sequential cancellation failed'; end if;

  -- Undo a mock change to source data by rolling back the failed replay.
  begin
    update public.point_records set points=1 where id=503;
    update public.point_records set deleted_at=now() where id=502;
    raise exception 'Drift accepted';
  exception when raise_exception then
    if sqlerrm not like 'Cannot reproduce%' then raise; end if;
  end;
  if exists(select from private.seondo_open_notice('2026-11-30 23:59+09') where reflection_id=104)
    or (select pages from private.seondo_open_notice('2026-12-01 00:01+09') where reflection_id=104)
      is distinct from 1 then raise exception 'Incorrect scheduled carryover'; end if;
  -- If the scheduled group is a duplicate, excluding it should leave the credit intact.
  begin
    update public.point_records set deleted_at=now() where id=104;
    if exists(select from private.seondo_open_notice('2026-12-01 00:01+09') where reflection_id=104)
      or private.seondo_merit_allocated(103)<>2 then raise exception 'Scheduled cancellation failed'; end if;
    raise exception 'restore fixture' using errcode='ZX001';
  exception when sqlstate 'ZX001' then null;
  end;
  select to_jsonb(b) into saved from discipline.seondo_notice_batches b where notice_day='2026-11-30';
  perform private.seondo_notice_action_at(false,'2026-12-01 09:00+09');
  if (select pages from discipline.seondo_notice_entries where reflection_id=104) is distinct from 1
    or private.seondo_merit_allocated(103)<>3
    or (select to_jsonb(b) from discipline.seondo_notice_batches b where notice_day='2026-11-30') is distinct from saved then
    raise exception 'Cutoff differed from preview or altered publication metadata';
  end if;
  begin
    update public.point_records set deleted_at=now() where id=102;
    raise exception 'Later cutoff ignored';
  exception when raise_exception then
    if sqlerrm not like 'Later cutoff%' then raise; end if;
  end;
end;
$$;
