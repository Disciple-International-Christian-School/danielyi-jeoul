-- Pending rollout. Confirm the live migration ledger before applying.
create table discipline.reflection_group_settings (
  id integer primary key check (id = 1),
  revision integer not null default 1 check (revision > 0),
  groups jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
alter table discipline.reflection_group_settings enable row level security;

insert into discipline.reflection_group_settings(id, groups) values (1, '[
  {"name":"초등","grades":[1,2,3,4,5,6]},
  {"name":"중등","grades":[7,8,9]},
  {"name":"고등","grades":[10,11,12]}
]'::jsonb);

create trigger reflection_group_settings_audit
  after update on discipline.reflection_group_settings
  for each row execute function private.write_discipline_audit_log();

create function private.get_reflection_group_settings()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or private.current_admin_role() is distinct from 'SEONDO' then
    raise exception '선도부 권한이 필요합니다.';
  end if;
  return (select jsonb_build_object('revision', revision, 'groups', groups)
    from discipline.reflection_group_settings where id = 1);
end;
$$;

create function private.save_reflection_group_settings(p_revision integer, p_groups jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  candidate jsonb;
  grade_value jsonb;
  group_name text;
  grade_number integer;
  seen_names text[] := array[]::text[];
  seen_grades integer[] := array[]::integer[];
  normalized jsonb := '[]'::jsonb;
  result jsonb;
begin
  if auth.uid() is null or private.current_admin_role() is distinct from 'SEONDO'
    or not coalesce(private.current_admin_is_lead(), false) then
    raise exception '선도부장 권한이 필요합니다.';
  end if;
  if jsonb_typeof(p_groups) is distinct from 'array' then
    raise exception '그룹 목록이 올바르지 않습니다.';
  end if;
  if jsonb_array_length(p_groups) not between 3 and 5 then
    raise exception '그룹 수는 3~5개여야 합니다.';
  end if;

  for candidate in select value from jsonb_array_elements(p_groups) loop
    group_name := btrim(candidate->>'name');
    if jsonb_typeof(candidate->'name') is distinct from 'string'
      or group_name = '' or char_length(group_name) > 30 or lower(group_name) = any(seen_names) then
      raise exception '그룹 이름은 1~30자이며 서로 달라야 합니다.';
    end if;
    seen_names := array_append(seen_names, lower(group_name));
    if jsonb_typeof(candidate->'grades') is distinct from 'array' then
      raise exception '그룹의 학년 목록이 올바르지 않습니다.';
    end if;
    if jsonb_array_length(candidate->'grades') = 0 then
      raise exception '모든 그룹에 학년을 하나 이상 배정해 주세요.';
    end if;
    for grade_value in select value from jsonb_array_elements(candidate->'grades') loop
      if jsonb_typeof(grade_value) <> 'number' or grade_value::text !~ '^([1-9]|1[0-2])$' then
        raise exception '1~12학년만 배정할 수 있습니다.';
      end if;
      grade_number := grade_value::text::integer;
      if grade_number = any(seen_grades) then
        raise exception '한 학년을 두 그룹에 배정할 수 없습니다.';
      end if;
      seen_grades := array_append(seen_grades, grade_number);
    end loop;
    normalized := normalized || jsonb_build_object('name',group_name,'grades',candidate->'grades');
  end loop;
  if cardinality(seen_grades) <> 12 then
    raise exception '1~12학년을 모두 배정해 주세요.';
  end if;

  update discipline.reflection_group_settings
    set groups = normalized, revision = revision + 1, updated_at = clock_timestamp(), updated_by = auth.uid()
    where id = 1 and revision = p_revision
    returning jsonb_build_object('revision', revision, 'groups', groups) into result;
  if not found then
    raise exception using errcode = '40001', message = '다른 계정에서 설정을 변경했습니다. 최신 설정을 열어 다시 확인해 주세요.';
  end if;
  return result;
end;
$$;

create function public.get_reflection_group_settings()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.get_reflection_group_settings();
$$;
create function public.save_reflection_group_settings(p_revision integer, p_groups jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.save_reflection_group_settings(p_revision, p_groups);
$$;

revoke all on table discipline.reflection_group_settings from public, anon, authenticated;
revoke all on function private.get_reflection_group_settings(), private.save_reflection_group_settings(integer,jsonb),
  public.get_reflection_group_settings(), public.save_reflection_group_settings(integer,jsonb) from public, anon, authenticated;
grant execute on function private.get_reflection_group_settings(), private.save_reflection_group_settings(integer,jsonb),
  public.get_reflection_group_settings(), public.save_reflection_group_settings(integer,jsonb) to authenticated;

-- Use the same Core-linked grade as v_reflections. Display group settings are
-- separate from the assigned grade scope of a SEONDO account.
create function private.seondo_can_access_reflection_point(p_point_record_id integer)
returns boolean language sql stable security invoker set search_path = '' as $$
  select case when account.scope = 'ALL' then true
    else exists (
      select 1 from public.point_records p
      join public.students s on s.core_student_id = p.core_student_id
      where p.id = p_point_record_id
        and case account.scope
          when 'ELEMENTARY' then s.grade between 1 and 6
          when 'MIDDLE' then s.grade between 7 and 8
          when 'HIGH' then s.grade between 9 and 12
          else false
        end
    )
  end
  from (select private.current_admin_scope() as scope) account
$$;

revoke all on function private.seondo_can_access_reflection_point(integer) from public, anon, authenticated;
grant execute on function private.seondo_can_access_reflection_point(integer) to authenticated;

alter policy reflection_records_read on public.reflection_records
  using (
    (select private.current_admin_role()) = 'SASAENG'
    or ((select private.current_admin_role()) = 'SEONDO' and private.seondo_can_access_reflection_point(point_record_id))
  );
alter policy reflection_records_write on public.reflection_records
  with check ((select private.current_admin_role()) = 'SEONDO' and private.seondo_can_access_reflection_point(point_record_id));
alter policy reflection_records_update on public.reflection_records
  using ((select private.current_admin_role()) = 'SEONDO' and private.seondo_can_access_reflection_point(point_record_id))
  with check ((select private.current_admin_role()) = 'SEONDO' and private.seondo_can_access_reflection_point(point_record_id));

-- Freeze the notice content as before. Apply the same read boundary to saved
-- notice rows and the reflection rows used for live previews.
alter policy seondo_notice_entries_read on discipline.seondo_notice_entries
  using (exists (
    select 1 from public.reflection_records r
    where r.id = seondo_notice_entries.reflection_id
  ));
