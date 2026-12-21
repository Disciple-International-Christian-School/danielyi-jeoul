-- Restore only verified, pre-receipt audit transactions. No original request ID is invented.
alter table discipline.penalty_groups
  alter column request_id drop not null,
  alter column grade drop not null,
  add column legacy_audit_id bigint unique,
  add column legacy_transaction text,
  add column legacy_student_ids uuid[],
  add constraint penalty_groups_origin_check check (
    (legacy_audit_id is null and request_id is not null and grade is not null
      and legacy_transaction is null and legacy_student_ids is null)
    or
    (legacy_audit_id is not null and request_id is null and legacy_transaction is not null
      and legacy_student_ids is not null and cardinality(legacy_student_ids)=cardinality(point_ids)
      and cancelled_at is null)
  );

-- One-time reconstruction. Audit INSERT tuple transaction ID, exact audit timestamp
-- and actor establish transaction membership. Uniform original values, distinct
-- student/request IDs and extant original ledger IDs are mandatory.
with audit as (
  select a.id audit_id,a.xmin::text tx,a.created_at audit_at,a.actor_user_id actor,
    a.after_data->>'request_id' request_id,a.after_data->>'core_student_id' student,
    a.after_data->>'type' type,a.after_data->>'source_type' source_type,
    a.after_data->>'recorded_at' occurred,a.after_data->>'item' item,
    a.after_data->>'points' points,a.after_data->>'created_at' original_created,
    a.after_data->>'created_by' author,p.id live_id
  from discipline.audit_logs a
  left join public.point_records p on p.id::text=a.entity_id
  where a.entity_type='point_records' and a.action='INSERT'
    and a.created_at < timestamptz '2026-12-21 15:31:15+00'
), recovered as (
  select min(audit_id) anchor,tx,audit_at,actor,min(occurred)::date occurred_on,
    min(item) item,min(points)::int points,
    array_agg(live_id order by live_id) point_ids,
    array_agg(student::uuid order by live_id) student_ids
  from audit
  group by tx,audit_at,actor
  having count(*)>=2 and count(distinct student)=count(*) and count(distinct request_id)=count(*)
    and count(distinct live_id)=count(*)
    and count(distinct (occurred,item,points,type,source_type,author,original_created))=1
    and bool_and(type='NEGATIVE' and source_type='MANUAL' and actor is not null
      and author=actor::text and request_id is not null)
), eligible as (
  select r.* from recovered r
  where not exists (select from discipline.penalty_groups g where g.point_ids && r.point_ids)
)
insert into discipline.penalty_groups(author,created_at,grade,homeroom,occurred_on,item,points,point_ids,
  legacy_audit_id,legacy_transaction,legacy_student_ids)
select u.id,e.audit_at,
  case when roster.found=cardinality(e.student_ids) and roster.grades=1 then roster.grade end,
  case when roster.found=cardinality(e.student_ids) and roster.grades=1
    and roster.rooms=1 and roster.rooms_present=cardinality(e.student_ids) then roster.room end,
  e.occurred_on,e.item,e.points,e.point_ids,e.anchor,e.tx,e.student_ids
from eligible e
left join auth.users u on u.id=e.actor
cross join lateral (
  select count(s.core_student_id) found,count(distinct s.grade) grades,min(s.grade) grade,
    count(distinct s.homeroom) rooms,count(s.homeroom) rooms_present,min(s.homeroom) room
  from unnest(e.student_ids) k(student_id)
  left join public.v_discipline_students s on s.core_student_id=k.student_id
) roster
order by e.audit_at,e.anchor
on conflict (legacy_audit_id) do nothing;

-- No original grade/class is stored in the audit event. Snapshot the roster
-- at restoration for display only; for a restricted actor recheck every original
-- student's current scope. An ALL-scope author may see their own departed members.
create function private.historical_penalty_group_access(g discipline.penalty_groups)
returns boolean language sql stable security invoker set search_path='' as $$
  select coalesce(g.author=auth.uid() and private.current_admin_role()='SEONDO'
    and (private.current_admin_scope()='ALL' or not exists (
      select from unnest(g.legacy_student_ids) k(student_id)
      left join public.v_discipline_students s on s.core_student_id=k.student_id
      where s.core_student_id is null or not private.penalty_group_access(s.grade)
    )),false)
$$;
revoke all on function private.historical_penalty_group_access(discipline.penalty_groups) from public,anon,authenticated;

create or replace function private.penalty_group_block(g discipline.penalty_groups)
returns text language plpgsql stable security invoker set search_path='' as $$
begin
  if g.legacy_audit_id is not null then return '소급 복원 이력 · 조회 전용'; end if;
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


create or replace function private.cancel_penalty_group(p_group_id bigint) returns int
language plpgsql security definer set search_path='' as $$
declare
  g discipline.penalty_groups%rowtype;
  reason text;
  affected int;
begin
  select * into g from discipline.penalty_groups
    where id=p_group_id and legacy_audit_id is null and author=auth.uid() and private.penalty_group_access(grade) for update;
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


-- A null date requests the most recent 100 receipts. An explicit day returns
-- that day's receipts. Counts reflect the current ledger; membership never changes.
create or replace function private.my_penalty_groups(p_day date) returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',g.id::text,'created_at',g.created_at,'occurred_on',g.occurred_on,'grade',g.grade,
    'homeroom',case when g.legacy_audit_id is not null and g.grade is null then '학급 미확인' else g.homeroom end,
    'item',g.item,'points',g.points,'size',cardinality(g.point_ids),
    'historical',g.legacy_audit_id is not null,
    'active_count',c.active_count,'cancelled_count',c.cancelled_count,
    'other_count',cardinality(g.point_ids)-c.active_count-c.cancelled_count,
    'blocked',private.penalty_group_block(g)) order by g.created_at desc,g.id desc),'[]'::jsonb)
  from (
    select g.* from discipline.penalty_groups g
    where g.author=auth.uid() and private.current_admin_role()='SEONDO'
      and (p_day is null or g.occurred_on=p_day)
      and case when g.legacy_audit_id is not null then private.historical_penalty_group_access(g)
        else private.penalty_group_access(g.grade) end
    order by g.created_at desc,g.id desc
    limit case when p_day is null then 100 else null end
  ) g
  cross join lateral (
    select count(*) filter(where p.id is not null and p.deleted_at is null and p.superseded_by_import_id is null)::int active_count,
      count(*) filter(where p.deleted_at is not null)::int cancelled_count
    from unnest(g.point_ids) k(id) left join public.point_records p on p.id=k.id
  ) c
$$;
