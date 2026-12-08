-- Run after the shared seondo fixture in a disposable database.
begin;
alter table public.admins add column is_lead boolean not null default false;
create or replace function private.current_admin_role() returns text language sql stable security definer set search_path = '' as $$
  select role from public.admins where user_id = auth.uid() and is_active;
$$;
create or replace function private.current_admin_is_lead() returns boolean language sql stable security definer set search_path = '' as $$
  select is_lead from public.admins where user_id = auth.uid() and is_active;
$$;
create table discipline.audit_logs (actor_user_id uuid, before_data jsonb, after_data jsonb);
create function private.write_discipline_audit_log()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into discipline.audit_logs values (auth.uid(), to_jsonb(old), to_jsonb(new));
  return new;
end;
$$;

\ir ../pending/reflection_group_settings.sql

insert into auth.users values
  ('10000000-0000-4000-8000-000000000001'), ('10000000-0000-4000-8000-000000000002'),
  ('10000000-0000-4000-8000-000000000003');
insert into public.admins values
  ('10000000-0000-4000-8000-000000000001', true, 'SEONDO', true),
  ('10000000-0000-4000-8000-000000000002', true, 'SEONDO', false),
  ('10000000-0000-4000-8000-000000000003', true, 'SASAENG', true);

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
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
select pg_temp.reject('select public.save_reflection_group_settings(1, null)', '선도부장 권한');
select pg_temp.reject('select groups from discipline.reflection_group_settings', 'permission denied');
do $$ begin
  assert public.get_reflection_group_settings()->'groups' = '[
    {"name":"초등","grades":[1,2,3,4,5,6]},
    {"name":"중등","grades":[7,8,9]}, {"name":"고등","grades":[10,11,12]}
  ]'::jsonb;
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
end $$;
reset role;
do $$ begin
  assert (select count(*)=2 from discipline.audit_logs);
  assert exists(select from discipline.audit_logs where actor_user_id='10000000-0000-4000-8000-000000000001'
    and after_data->'groups'->0->>'name'='초등 저학년' and after_data->>'revision'='2');
end $$;
rollback;
