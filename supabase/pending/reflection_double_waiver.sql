-- Pending rollout. Apply in a transaction after checking the live migration ledger.
create table discipline.reflection_double_waivers (
  id integer primary key references public.reflection_records(id) on delete cascade,
  pages integer not null check (pages > 0),
  waived_at timestamptz not null,
  waived_by uuid references auth.users(id) on delete set null
);
alter table discipline.reflection_double_waivers enable row level security;
create policy reflection_double_waivers_read on discipline.reflection_double_waivers
  for select to authenticated using ((select private.current_admin_role()) is not null);
grant select (id, pages) on discipline.reflection_double_waivers to authenticated, service_role;

create trigger reflection_double_waivers_audit
  after insert or delete on discipline.reflection_double_waivers
  for each row execute function private.write_discipline_audit_log();

-- An existing undo of submission removes the current waiver. The audit trail keeps the decision.
create function private.clear_reflection_double_waiver()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from discipline.reflection_double_waivers where id = new.id;
  return new;
end;
$$;

create trigger reflection_double_waiver_on_reopen
  after update of submitted on public.reflection_records
  for each row when (old.submitted and not new.submitted)
  execute function private.clear_reflection_double_waiver();

create function private.submit_reflection_without_double(p_reflection_id integer)
returns void language plpgsql security definer set search_path = '' as $$
declare
  scope public.discipline_scope;
  already_submitted boolean;
  required_pages integer;
  action_at timestamptz;
begin
  if auth.uid() is null or private.current_admin_role() is distinct from 'SEONDO' then
    raise exception '선도부 권한이 필요합니다.';
  end if;
  scope := private.current_admin_scope();
  select r.submitted into already_submitted
  from public.reflection_records r
  join public.point_records p on p.id = r.point_record_id
  join public.v_discipline_students s on s.core_student_id = p.core_student_id
  where r.id = p_reflection_id
    and p.type = 'NEGATIVE' and p.deleted_at is null and p.superseded_by_import_id is null
    and p.recorded_at <= private.kst_today()
    and case scope
      when 'ALL' then s.grade between 1 and 12
      when 'ELEMENTARY' then s.grade between 1 and 6
      when 'MIDDLE' then s.grade between 7 and 8
      when 'HIGH' then s.grade between 9 and 12
      else false end
  for update of r;
  if not found then raise exception '담당 범위의 반성문을 선택해 주세요.'; end if;

  if already_submitted then
    if exists (select from discipline.reflection_double_waivers where id = p_reflection_id) then return; end if;
    raise exception '이미 제출 완료된 반성문입니다.';
  end if;

  action_at := clock_timestamp();
  select q.pages / 2 into required_pages from private.seondo_open_notice(action_at) q
  where q.reflection_id = p_reflection_id and q.is_double and q.pages > 0;
  if not found then raise exception '현재 2배 제출 대상인 반성문만 해제할 수 있습니다.'; end if;

  insert into discipline.reflection_double_waivers (id, pages, waived_at, waived_by)
  values (p_reflection_id, required_pages, action_at, auth.uid());

  update public.reflection_records
  set submitted = true, submitted_at = action_at
  where id = p_reflection_id;
end;
$$;

create function public.submit_reflection_without_double(p_reflection_id integer)
returns void language sql security invoker set search_path = '' as $$
  select private.submit_reflection_without_double(p_reflection_id);
$$;
revoke all on function private.clear_reflection_double_waiver(), private.submit_reflection_without_double(integer),
  public.submit_reflection_without_double(integer) from public, anon, authenticated;
grant execute on function private.submit_reflection_without_double(integer),
  public.submit_reflection_without_double(integer) to authenticated;

-- Keep the original reporting view for selection rules and settlement calculations.
-- The UI history also needs waived submissions accepted before their first print cutoff.
create view public.v_daniels_reflections_with_waivers with (security_invoker = true) as
select r.*, w.id is not null as double_waived, w.pages as waived_pages
from public.v_reflections r
left join discipline.reflection_double_waivers w on w.id = r.id and r.submitted
union all
select r.id, p.id, s.legacy_student_id, s.name, s.grade, p.item, p.points, p.recorded_at,
  r.submitted, r.submission_deadline, r.submitted_at, 'SUBMITTED'::text, r.due_at, r.deadline_change_reason,
  case
    when s.grade between 1 and 6 then 'ELEMENTARY'::public.discipline_scope
    when s.grade between 7 and 8 then 'MIDDLE'::public.discipline_scope
    else 'HIGH'::public.discipline_scope
  end,
  p.core_student_id, date_trunc('week', p.recorded_at::timestamp)::date,
  coalesce(scores.positive_points - scores.negative_points, 0), s.homeroom,
  private.seondo_second_deadline(r.due_at, s.grade), true, w.pages, false, null::date,
  true, w.pages
from discipline.reflection_double_waivers w
join public.reflection_records r on r.id = w.id and r.submitted
join public.point_records p on p.id = r.point_record_id and p.deleted_at is null and p.superseded_by_import_id is null
join public.v_discipline_students s on s.core_student_id = p.core_student_id
left join public.v_weekly_scores_core_shadow scores on scores.core_student_id = p.core_student_id
  and scores.week_start = date_trunc('week', p.recorded_at::timestamp)::date
where not exists (select from public.v_reflections original where original.id = r.id);

revoke all on public.v_daniels_reflections_with_waivers from public, anon;
grant select on public.v_daniels_reflections_with_waivers to authenticated, service_role;
