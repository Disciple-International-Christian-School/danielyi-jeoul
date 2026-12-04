-- Add one atomic, idempotent group write path for both merits and demerits.
-- The existing demerit-only RPC remains available for older clients.
create function public.create_group_point_once(
  p_grade int,
  p_homeroom text,
  p_student_ids uuid[],
  p_type public.point_type,
  p_item text,
  p_points int,
  p_recorded_at date,
  p_request_id uuid
)
returns int
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_scope public.discipline_scope;
  v_roster uuid[];
  v_expected uuid[];
  v_student uuid;
begin
  if auth.uid() is null or private.current_admin_role() is distinct from 'SEONDO' then
    raise exception '선도부 권한이 필요합니다.';
  end if;

  v_scope := private.current_admin_scope();
  if p_grade is null or p_grade not between 1 and 12 or not coalesce(
    v_scope = 'ALL'
    or (v_scope = 'ELEMENTARY' and p_grade between 1 and 6)
    or (v_scope = 'MIDDLE' and p_grade between 7 and 8)
    or (v_scope = 'HIGH' and p_grade between 9 and 12),
    false
  ) then
    raise exception '담당 범위의 학년을 선택하세요.';
  end if;

  if p_request_id is null or cardinality(p_student_ids) is null or cardinality(p_student_ids) = 0 then
    raise exception '대상 학생과 저장 요청 ID가 필요합니다.';
  end if;

  select array_agg(core_student_id order by core_student_id)
  into v_roster
  from public.v_discipline_students
  where grade = p_grade
    and (p_homeroom is null or homeroom = p_homeroom);

  select array_agg(id order by id)
  into v_expected
  from unnest(p_student_ids) as ids(id);

  if v_roster is distinct from v_expected then
    raise exception '대상 명부가 바뀌었거나 Core 연결이 누락됐습니다. 새로고침 후 다시 확인해주세요.';
  end if;

  foreach v_student in array v_roster loop
    perform public.create_point_record_once(
      v_student,
      p_type,
      p_item,
      p_points,
      p_recorded_at,
      md5(p_request_id::text || ':' || v_student::text)::uuid,
      false
    );
  end loop;

  return cardinality(v_roster);
end;
$$;

revoke all on function public.create_group_point_once(int,text,uuid[],public.point_type,text,int,date,uuid) from public,anon;
grant execute on function public.create_group_point_once(int,text,uuid[],public.point_type,text,int,date,uuid) to authenticated,service_role;
