-- Rehearse in a rollback transaction. Never infer membership for historical entries.
create table discipline.penalty_groups (
  id bigint generated always as identity primary key,
  -- Preserve the receipt if its account is retired, as with point_records.created_by.
  author uuid references auth.users(id) on delete set null,
  request_id uuid not null,
  created_at timestamptz not null default now(),
  grade int not null check (grade between 1 and 12),
  homeroom text,
  occurred_on date not null,
  item text not null,
  points int not null,
  point_ids int[] not null check (cardinality(point_ids) > 0),
  cancelled_at timestamptz,
  unique(author, request_id)
);
alter table discipline.penalty_groups enable row level security;
revoke all on discipline.penalty_groups from public, anon, authenticated;
create index penalty_groups_by_day on discipline.penalty_groups(author, occurred_on);

create function private.penalty_group_access(p_grade int) returns boolean
language sql stable security invoker set search_path='' as $$
  select coalesce(auth.uid() is not null and private.current_admin_role()='SEONDO'
    and case private.current_admin_scope()
      when 'ALL' then p_grade between 1 and 12
      when 'ELEMENTARY' then p_grade between 1 and 6
      when 'MIDDLE' then p_grade between 7 and 8
      when 'HIGH' then p_grade between 9 and 12
      else false end, false)
$$;

-- The existing writer remains an invoker and retains the same per-student retry keys.
-- Recheck provenance even if the helper is called directly. No client-supplied point IDs.
create function private.capture_penalty_group(p_request uuid, p_grade int, p_room text, p_roster uuid[])
returns void language plpgsql security definer set search_path='' as $$
declare
  ids int[];
  original discipline.penalty_groups%rowtype;
  first_row public.point_records%rowtype;
begin
  if not private.penalty_group_access(p_grade) or p_roster is null or
     p_roster is distinct from (select array_agg(core_student_id order by core_student_id)
       from public.v_discipline_students where grade=p_grade and (p_room is null or homeroom=p_room))
  then raise exception '담당 학년과 대상 명부를 확인하세요.'; end if;

  select array_agg(p.id order by s.id) into ids
  from unnest(p_roster) s(id)
  join public.point_records p on p.created_by=auth.uid() and p.core_student_id=s.id
    and p.request_id=md5(p_request::text || ':' || s.id::text)::uuid and p.type='NEGATIVE';
  if cardinality(ids) is distinct from cardinality(p_roster) then
    raise exception '단체 벌점 저장 건수가 일치하지 않습니다.';
  end if;
  select * into original from discipline.penalty_groups
    where author=auth.uid() and request_id=p_request;
  if found then
    if original.point_ids is distinct from ids or original.grade<>p_grade
       or original.homeroom is distinct from p_room then
      raise exception '이 요청은 다른 입력 묶음에 사용됐습니다.';
    end if;
    if original.cancelled_at is not null then raise exception '이미 취소된 묶음입니다.'; end if;
    return;
  end if;
  select * into strict first_row from public.point_records where id=ids[1];
  if exists (select from public.point_records p where p.id=any(ids) and
    (p.created_at is distinct from now() or p.deleted_at is not null or p.superseded_by_import_id is not null
     or p.source_type is distinct from 'MANUAL' or
     (p.recorded_at,p.item,p.points) is distinct from (first_row.recorded_at,first_row.item,first_row.points)))
  then raise exception '기존 기록을 새 묶음으로 등록할 수 없습니다.'; end if;
  insert into discipline.penalty_groups(author,request_id,grade,homeroom,occurred_on,item,points,point_ids)
    values(auth.uid(),p_request,p_grade,p_room,first_row.recorded_at,first_row.item,first_row.points,ids);
end $$;

create or replace function public.create_group_point_once(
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

  if p_type = 'NEGATIVE' then
    perform private.capture_penalty_group(p_request_id, p_grade, p_homeroom, v_roster);
  end if;

  return cardinality(v_roster);
end;
$$;

-- One eligibility check for the preview and the final locked write.
create function private.penalty_group_block(g discipline.penalty_groups)
returns text language plpgsql stable security invoker set search_path='' as $$
begin
  if g.cancelled_at is not null then return '취소 완료'; end if;
  if g.occurred_on < private.kst_today() then return '지난 발생일 · 담당자 검토 필요'; end if;
  if exists (select from discipline.seondo_closures where
     (kind='WEEKLY' and period_start=date_trunc('week',g.occurred_on::timestamp)::date)
     or (kind='MONTHLY' and period_start=date_trunc('month',g.occurred_on::timestamp)::date))
  then return '정산 완료 · 담당자 검토 필요'; end if;
  if exists (select from unnest(g.point_ids) k(id)
    left join public.point_records p on p.id=k.id
    left join public.v_discipline_students s on s.core_student_id=p.core_student_id
    left join public.reflection_records r on r.point_record_id=p.id
    where p.id is null or r.id is null or p.deleted_at is not null or p.superseded_by_import_id is not null
       or p.created_by is distinct from g.author or p.type is distinct from 'NEGATIVE'
       or p.updated_at is distinct from g.created_at or p.source_type is distinct from 'MANUAL'
       or p.request_id is distinct from md5(g.request_id::text || ':' || p.core_student_id::text)::uuid
       or (p.recorded_at,p.item,p.points) is distinct from (g.occurred_on,g.item,g.points)
       or s.grade is distinct from g.grade or (g.homeroom is not null and s.homeroom is distinct from g.homeroom))
  then return '기록이나 명부가 변경됐습니다. 개별 이력을 확인하세요.'; end if;
  if exists (select from public.reflection_records r where r.point_record_id=any(g.point_ids) and
    (r.submitted or r.submitted_at is not null or r.deadline_changed_by is not null
      or exists (select from discipline.seondo_notice_entries e where e.reflection_id=r.id)
      or exists (select from discipline.seondo_merit_allocations a where a.reflection_id=r.id)))
  then return '공지 마감·상쇄·제출 또는 기한 변경 이력 있음 · 담당자 검토 필요'; end if;
  return null;
end $$;

create function private.my_penalty_groups(p_day date) returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',g.id::text,'created_at',g.created_at,'occurred_on',g.occurred_on,'grade',g.grade,
    'homeroom',g.homeroom,'item',g.item,'points',g.points,'size',cardinality(g.point_ids),
    'blocked',private.penalty_group_block(g)) order by g.created_at desc,g.id desc),'[]'::jsonb)
  from discipline.penalty_groups g where g.author=auth.uid() and g.occurred_on=p_day
    and private.penalty_group_access(g.grade)
$$;

create function private.cancel_penalty_group(p_group_id bigint) returns int
language plpgsql security definer set search_path='' as $$
declare
  g discipline.penalty_groups%rowtype;
  reason text;
  affected int;
begin
  select * into g from discipline.penalty_groups
    where id=p_group_id and author=auth.uid() and private.penalty_group_access(grade) for update;
  if not found then raise exception '취소할 수 있는 입력 묶음이 없습니다.'; end if;
  if g.cancelled_at is not null then return 0; end if;
  -- Serialize with cutoff, publication and settlement. Lock members before rechecking.
  perform from discipline.seondo_policy where singleton for update;
  if not found then raise exception '공지 정책을 확인할 수 없습니다.'; end if;
  perform from public.point_records where id=any(g.point_ids) order by id for update;
  perform from public.reflection_records where point_record_id=any(g.point_ids) order by id for update;
  if not private.penalty_group_access(g.grade) then raise exception '담당 범위를 다시 확인하세요.'; end if;
  reason := private.penalty_group_block(g);
  if reason is not null then raise exception '%',reason; end if;
  update public.point_records set deleted_at=now()
    where id=any(g.point_ids) and created_by=auth.uid() and deleted_at is null;
  get diagnostics affected = row_count;
  if affected<>cardinality(g.point_ids) then raise exception '취소 건수 불일치로 전체 취소를 중단했습니다.'; end if;
  update discipline.penalty_groups set cancelled_at=now() where id=g.id;
  return affected;
end $$;

create function public.my_penalty_groups(p_day date) returns jsonb
language sql stable security invoker set search_path='' as $$ select private.my_penalty_groups(p_day) $$;
create function public.cancel_penalty_group(p_group_id bigint) returns int
language sql security invoker set search_path='' as $$ select private.cancel_penalty_group(p_group_id) $$;

revoke all on function private.penalty_group_access(int), private.penalty_group_block(discipline.penalty_groups),
  private.capture_penalty_group(uuid,int,text,uuid[]), private.my_penalty_groups(date),
  private.cancel_penalty_group(bigint), public.my_penalty_groups(date), public.cancel_penalty_group(bigint)
  from public,anon,authenticated;
grant execute on function private.capture_penalty_group(uuid,int,text,uuid[]), private.my_penalty_groups(date),
  private.cancel_penalty_group(bigint), public.my_penalty_groups(date), public.cancel_penalty_group(bigint) to authenticated;
