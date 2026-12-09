-- Run after the shared seondo fixture in a disposable database.
begin;
select set_config('test.today', '2026-12-09', true);
alter table public.admins
  add column is_lead boolean not null default false,
  add column discipline_scope public.discipline_scope;
create or replace function private.current_admin_role() returns text language sql stable security definer set search_path = '' as $$
  select role from public.admins where user_id = auth.uid() and is_active;
$$;
create or replace function private.current_admin_is_lead() returns boolean language sql stable security definer set search_path = '' as $$
  select is_lead from public.admins where user_id = auth.uid() and is_active;
$$;
create function private.current_admin_scope() returns public.discipline_scope language sql stable security definer set search_path = '' as $$
  select discipline_scope from public.admins where user_id = auth.uid() and is_active;
$$;
alter table public.reflection_records enable row level security;
grant select, insert, update on public.reflection_records to authenticated;
grant select on public.v_reflections, public.v_reflection_eligible_penalties to authenticated;
create policy reflection_records_read on public.reflection_records for select to authenticated using (false);
create policy reflection_records_write on public.reflection_records for insert to authenticated with check (false);
create policy reflection_records_update on public.reflection_records for update to authenticated using (false) with check (false);
create table discipline.audit_logs (actor_user_id uuid, before_data jsonb, after_data jsonb);
create function private.write_discipline_audit_log()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into discipline.audit_logs values (auth.uid(), to_jsonb(old), to_jsonb(new));
  return new;
end;
$$;

\ir ../migrations/20261208083140_reflection_group_settings.sql

insert into auth.users values
  ('10000000-0000-4000-8000-000000000001'), ('10000000-0000-4000-8000-000000000002'),
  ('10000000-0000-4000-8000-000000000003'), ('10000000-0000-4000-8000-000000000004'),
  ('10000000-0000-4000-8000-000000000005');
insert into public.admins values
  ('10000000-0000-4000-8000-000000000001', true, 'SEONDO', true, 'ALL'),
  ('10000000-0000-4000-8000-000000000002', true, 'SEONDO', false, 'MIDDLE'),
  ('10000000-0000-4000-8000-000000000003', true, 'SASAENG', true, null),
  ('10000000-0000-4000-8000-000000000004', true, 'SEONDO', false, 'HIGH'),
  ('10000000-0000-4000-8000-000000000005', true, 'SEONDO', false, null);
insert into core.students values
  ('20000000-0000-4000-8000-000000000008'), ('20000000-0000-4000-8000-000000000009');
insert into public.students values
  (8, '20000000-0000-4000-8000-000000000008', 8, 'Synthetic G8', 'G8'),
  (9, '20000000-0000-4000-8000-000000000009', 9, 'Synthetic G9', 'G9');
insert into public.point_records(id,core_student_id,created_at,recorded_at,points,type,item)
select id, core_student_id, '2026-12-08 09:00+09', '2026-12-08', 8, 'NEGATIVE', 'Synthetic' from public.students;
insert into public.reflection_records(id,point_record_id,due_at,submission_deadline)
select id, id, '2026-12-08 17:00+09', '2026-12-08' from public.students;
insert into discipline.seondo_policy(starts_at) values ('2026-11-18 00:00+09');
with batch as (
  insert into discipline.seondo_notice_batches(notice_day, cutoff_at, cutoff_by)
  values ('2026-12-08', '2026-12-08 13:00+09', '10000000-0000-4000-8000-000000000001') returning id
)
insert into discipline.seondo_notice_entries(batch_id,reflection_id,core_student_id,grade,student_name,item,occurred_on,pages)
select batch.id, s.id, s.core_student_id, s.grade, s.name, 'Synthetic', '2026-12-08', 1 from batch cross join public.students s;

-- Compare the complete RPC response with both a canonical row and a legacy
-- row that has no canonical notice. Keep the same transaction clock and scope.
update discipline.seondo_notice_entries set is_double = true where reflection_id = 9;
create temp table original_notice (actor uuid, day date, response jsonb);
grant select, insert on original_notice to authenticated;
create function pg_temp.check_notices(capture boolean)
returns void language plpgsql as $$
declare
  user_id uuid;
  notice_date date;
  result jsonb;
begin
  for account in 1..5 loop
    user_id := ('10000000-0000-4000-8000-00000000000' || account)::uuid;
    perform set_config('request.jwt.claim.sub', user_id::text, true);
    foreach notice_date in array array[date '2026-12-07', date '2026-12-08', date '2026-12-09'] loop
      result := public.get_seondo_notice(notice_date);
      if capture then
        insert into original_notice values (user_id, notice_date, result);
      else
        assert result is not distinct from (
          select response from original_notice where actor = user_id and day = notice_date
        ), 'The optimized notice must preserve the full response';
      end if;
    end loop;
  end loop;
end $$;
set local role authenticated;
select pg_temp.check_notices(true);
reset role;
\ir ../migrations/20261209002252_optimize_frozen_seondo_notice_reads.sql
\ir ../migrations/20261209081412_reuse_full_scope_for_reflection_reads.sql
set local role authenticated;
select pg_temp.check_notices(false);
reset role;
update discipline.seondo_notice_entries set is_double = false where reflection_id = 9;

create function pg_temp.reject(statement text, reason text) returns void language plpgsql as $$
begin
  begin execute statement;
  exception when others then
    if position(reason in sqlerrm) > 0 then return; end if;
    raise;
  end;
  raise exception 'Expected rejection: %', statement;
end $$;

set local role anon;
select pg_temp.reject('select public.get_reflection_group_settings()', 'permission denied');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
select pg_temp.reject('select public.get_reflection_group_settings()', '선도부 권한');
select pg_temp.reject('select public.save_reflection_group_settings(1, null)', '선도부장 권한');
do $$ begin
  assert (select count(*) = 2 from public.reflection_records);
  update public.reflection_records set submitted = true;
  assert not found;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
select pg_temp.reject('select public.save_reflection_group_settings(1, null)', '선도부장 권한');
select pg_temp.reject('select groups from discipline.reflection_group_settings', 'permission denied');
do $$ begin
  assert public.get_reflection_group_settings()->'groups' = '[
    {"name":"초등","grades":[1,2,3,4,5,6]},
    {"name":"중등","grades":[7,8,9]}, {"name":"고등","grades":[10,11,12]}
  ]'::jsonb;
  assert (select array_agg(id) from public.reflection_records) = array[8];
  assert (select array_agg(reflection_id) from discipline.seondo_notice_entries) = array[8];
  assert (select array_agg(id) from public.v_reflections) = array[8];
  assert public.get_seondo_notice('2026-12-08')->'entries'->0->>'grade' = '8';
  assert jsonb_array_length(public.get_seondo_notice('2026-12-08')->'entries') = 1;
  update public.reflection_records set submitted = true where id = 8;
  assert found;
  update public.reflection_records set submitted = true where id = 9;
  assert not found;
end $$;

select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
select pg_temp.reject($q$select public.save_reflection_group_settings(1, '{}')$q$, '그룹 목록');
select pg_temp.reject($q$select public.save_reflection_group_settings(1, '[]')$q$, '그룹 수');
select pg_temp.reject($q$select public.save_reflection_group_settings(1, '[{"name":"A","grades":[1,2]},{"name":"B","grades":[2,3]},{"name":"C","grades":[4]}]')$q$, '두 그룹');
select pg_temp.reject($q$select public.save_reflection_group_settings(1, '[{"name":"A","grades":[1]},{"name":" a ","grades":[2]},{"name":"C","grades":[3]}]')$q$, '그룹 이름');
select pg_temp.reject($q$select public.save_reflection_group_settings(1, '[{"name":"A","grades":[1]},{"name":"B","grades":[2]},{"name":"C","grades":[13]}]')$q$, '1~12학년');
select pg_temp.reject($q$select public.save_reflection_group_settings(1, '[{"name":"A","grades":[1]},{"name":"B","grades":[2]},{"name":"C","grades":[3]}]')$q$, '모두 배정');
select pg_temp.reject($q$select public.save_reflection_group_settings(1, '[{"name":"A","grades":[1]},{"name":"B","grades":[]},{"name":"C","grades":[3]}]')$q$, '하나 이상');
select public.save_reflection_group_settings(1, '[
  {"name":" 초등 저학년 ","grades":[1,2,3]}, {"name":"초등 고학년","grades":[4,5,6]},
  {"name":"중등","grades":[7,8,9]}, {"name":"고등","grades":[10,11,12]}
]');
select pg_temp.reject($q$select public.save_reflection_group_settings(1, public.get_reflection_group_settings()->'groups')$q$, '다른 계정');
select public.save_reflection_group_settings(2, '[
  {"name":"초등 저학년","grades":[1,2,3]}, {"name":"초등 고학년","grades":[4,5,6]},
  {"name":"중등","grades":[7,8]}, {"name":"고등 A","grades":[9,10]}, {"name":"고등 B","grades":[11,12]}
]');
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
do $$ declare settings jsonb := public.get_reflection_group_settings(); begin
  assert settings->>'revision'='3' and jsonb_array_length(settings->'groups')=5;
  assert settings->'groups'->3->'grades'='[9,10]'::jsonb;
  assert (select array_agg(id) from public.reflection_records) = array[8];
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',true);
do $$ begin
  assert (select array_agg(id) from public.reflection_records) = array[9];
  assert (select array_agg(reflection_id) from discipline.seondo_notice_entries) = array[9];
  assert (select array_agg(id) from public.v_reflections) = array[9];
  assert public.get_seondo_notice('2026-12-08')->'entries'->0->>'grade' = '9';
  assert jsonb_array_length(public.get_seondo_notice('2026-12-08')->'entries') = 1;
  update public.reflection_records set submitted = true where id = 9;
  assert found;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000005',true);
do $$ begin
  assert (select count(*) = 0 from public.reflection_records);
  assert (select count(*) = 0 from discipline.seondo_notice_entries);
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
do $$ begin
  assert (select count(*) = 2 from public.reflection_records where submitted);
  assert (select count(*) = 2 from discipline.seondo_notice_entries);
end $$;
reset role;
do $$ begin
  assert (select count(*)=2 from discipline.audit_logs);
  assert exists(select from discipline.audit_logs where actor_user_id='10000000-0000-4000-8000-000000000001'
    and after_data->'groups'->0->>'name'='초등 저학년' and after_data->>'revision'='2');
end $$;
delete from discipline.seondo_notice_entries;
delete from discipline.seondo_notice_batches;
update public.reflection_records set submitted = false;
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
do $$ begin
  assert (select array_agg(reflection_id)
    from private.seondo_open_notice('2026-12-08 12:00+09')) = array[8];
end $$;
reset role;
rollback;
