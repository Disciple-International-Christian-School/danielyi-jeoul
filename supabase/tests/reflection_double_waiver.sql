-- Run after the notice allocator tests in the isolated CI database.
begin;
alter table public.admins add column discipline_scope public.discipline_scope;
create function private.current_admin_scope() returns public.discipline_scope
language sql stable security definer set search_path = '' as $$
  select discipline_scope from public.admins where user_id = auth.uid() and is_active;
$$;
create table discipline.audit_logs (
  actor_user_id uuid, action text, entity_type text, entity_id text, before_data jsonb, after_data jsonb
);
create function private.write_discipline_audit_log()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    insert into discipline.audit_logs values (auth.uid(), tg_op, tg_table_name, old.id::text, to_jsonb(old), null);
    return old;
  end if;
  insert into discipline.audit_logs values (auth.uid(), tg_op, tg_table_name, new.id::text, null, to_jsonb(new));
  return new;
end;
$$;

grant select on public.v_reflections, public.v_reflection_eligible_penalties to authenticated, service_role;
grant update (submitted, submitted_at) on public.reflection_records to authenticated;
\ir ../pending/reflection_double_waiver.sql

insert into auth.users values ('10000000-0000-4000-8000-000000000001');
insert into public.admins values ('10000000-0000-4000-8000-000000000001', true, 'SEONDO', 'MIDDLE');
insert into core.students values ('20000000-0000-4000-8000-000000000001'), ('20000000-0000-4000-8000-000000000002');
insert into public.students values
  (1,'20000000-0000-4000-8000-000000000001',8,'Synthetic middle','G8'),
  (2,'20000000-0000-4000-8000-000000000002',9,'Synthetic high','G9');
insert into discipline.seondo_policy(starts_at) values (now() - interval '30 days');
insert into public.point_records(id,core_student_id,created_at,recorded_at,points,type,item)
select n, s.core_student_id, now() - interval '2 days',
  private.kst_today() + case when n=6 then 1 else -2 end, 3, 'NEGATIVE', 'Synthetic item'
from generate_series(1,6) n join public.students s on s.id = case when n=2 then 2 else 1 end;
update public.point_records set deleted_at = now() where id = 5;
insert into public.reflection_records(id,point_record_id,due_at,submission_deadline)
select id,id, now() + case when id=3 then interval '1 day' else interval '-1 day' end, private.kst_today() - 1
from public.point_records;

-- One of the doubled reflections already has a canonical print snapshot.
insert into discipline.seondo_notice_batches(notice_day,cutoff_at,cutoff_by)
values (private.kst_today() - 1, now() - interval '1 day', '10000000-0000-4000-8000-000000000001');
insert into discipline.seondo_notice_entries(batch_id,reflection_id,core_student_id,grade,homeroom,student_name,item,occurred_on,pages,due_at)
select b.id,r.id,p.core_student_id,8,'G8','Synthetic middle',p.item,p.recorded_at,2,r.due_at
from public.reflection_records r join public.point_records p on p.id = r.point_record_id
cross join discipline.seondo_notice_batches b where r.id = 4;

create function pg_temp.expect_denied(statement text, reason text) returns void language plpgsql as $$
begin
  begin execute statement;
  exception when raise_exception then
    if position(reason in sqlerrm) > 0 then return; end if;
    raise;
  when insufficient_privilege then
    if reason = 'permission denied' then return; end if;
    raise;
  end;
  raise exception 'Expected rejection: %', statement;
end $$;
set local role anon;
select pg_temp.expect_denied('select public.submit_reflection_without_double(1)', 'permission denied');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
select pg_temp.expect_denied('select public.submit_reflection_without_double(1)', '선도부 권한');
select set_config('test.role','lead',true);
select pg_temp.expect_denied('select public.submit_reflection_without_double(2)', '담당 범위');
select pg_temp.expect_denied('select public.submit_reflection_without_double(3)', '2배 제출 대상');
select pg_temp.expect_denied('select public.submit_reflection_without_double(5)', '담당 범위');
select pg_temp.expect_denied('select public.submit_reflection_without_double(6)', '담당 범위');
select pg_temp.expect_denied('delete from discipline.reflection_double_waivers where id = 1', 'permission denied');

do $$ begin
  assert exists(select from private.seondo_open_notice(now()) where reflection_id=1 and pages=6 and is_double);
  assert exists(select from private.seondo_open_notice(now()) where reflection_id=4 and pages=4 and is_double);
  assert not exists(select from public.v_reflections where id=1);
end $$;
select public.submit_reflection_without_double(1);
select public.submit_reflection_without_double(1);
select public.submit_reflection_without_double(4);

do $$ begin
  assert (select count(*)=2 from public.v_daniels_reflections_with_waivers where id in (1,4) and submitted and double_waived);
  assert (select waived_pages=3 and submitted_at>due_at from public.v_daniels_reflections_with_waivers where id=1);
  assert (select waived_pages=2 from public.v_daniels_reflections_with_waivers where id=4);
  assert not exists(select from public.v_reflections where id=1), 'An unprinted waiver must not add a legacy training source row';
  assert not exists(select from private.seondo_open_notice(now()+interval '1 second') where reflection_id in (1,4));
  assert not exists(select from public.v_daniels_reflections_with_waivers where id in (2,3,5,6) and double_waived);
end $$;

-- The existing undo reopens the obligation under its original deadline and pages.
update public.reflection_records set submitted=false, submitted_at=null where id=4;
do $$ begin
  assert exists(select from private.seondo_open_notice(now()+interval '1 second') where reflection_id=4 and pages=4 and is_double);
  assert (select not double_waived and waived_pages is null from public.v_daniels_reflections_with_waivers where id=4);
end $$;
reset role;
do $$ begin
  assert (select count(*)=1 from discipline.reflection_double_waivers);
  assert exists(select from discipline.reflection_double_waivers w join public.reflection_records r on r.id=w.id
    where w.id=1 and r.submitted_at=w.waived_at and w.waived_by='10000000-0000-4000-8000-000000000001');
  assert (select count(*)=3 from discipline.audit_logs where entity_type='reflection_double_waivers');
  assert (select pages=2 and not is_double from discipline.seondo_notice_entries where reflection_id=4);
end $$;
rollback;
