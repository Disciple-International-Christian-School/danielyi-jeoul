-- Pending rollout. Apply transactionally after reconciling the live migration ledger.
-- Older weekly settlements keep their status and their Sunday-based month.
alter table discipline.seondo_weekly_training
  add column confirmed_at timestamptz,
  add column review_revision integer not null default 0,
  add column is_confirmed boolean generated always as
    (week_start < date '2026-12-07' or confirmed_at is not null) stored;

create function private.training_month(p_week date)
returns date language sql immutable strict set search_path = '' as $$
  select date_trunc('month', (case when p_week < date '2026-12-07' then p_week + 6 else p_week end)::timestamp)::date
$$;

-- A previously published monthly roster must never be silently reinterpreted.
do $$ begin
  if exists (select from discipline.seondo_closures where kind = 'MONTHLY' and period_start >= date '2026-12-01') then
    raise exception '12월 이후 이미 마감한 징계 결산이 있어 적용 전 검토가 필요합니다.';
  end if;
end $$;

CREATE OR REPLACE FUNCTION private.seondo_finalize(p_now timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  policy_start timestamptz;
  period record;
begin
  select starts_at into policy_start from discipline.seondo_policy where singleton for update;
  if policy_start is null or p_now < policy_start then return; end if;

  for period in
    select s.week_start, (((s.week_start + 6) + time '23:59') at time zone 'Asia/Seoul') as closes_at
    from (
      select series.d::date as week_start from generate_series(
        date_trunc('week', policy_start at time zone 'Asia/Seoul'),
        date_trunc('week', p_now at time zone 'Asia/Seoul'), interval '7 days'
      ) series(d)
    ) s
    where (((s.week_start + 6) + time '23:59') at time zone 'Asia/Seoul') <= p_now
      and not exists (select from discipline.seondo_closures c where c.kind = 'WEEKLY' and c.period_start = s.week_start)
    order by s.week_start
  loop
    insert into discipline.seondo_weekly_training (week_start, core_student_id, grade, homeroom, student_name, weekly_net, reasons)
    with scores as (
      select p.core_student_id,
        sum(case when p.type = 'NEGATIVE' then -p.points else p.points end)::integer as net,
        count(*) filter (where p.type = 'NEGATIVE') as penalty_incident_count
      from public.point_records p
      where p.recorded_at between period.week_start and period.week_start + 6
        and p.created_at <= period.closes_at and p.deleted_at is null and p.superseded_by_import_id is null
      group by p.core_student_id
    ), deadlines as (
      select r.core_student_id, r.submitted_at, r.submitted, r.double_submit_deadline,
        case when r.seondo_managed then r.double_submit_deadline
        else (((r.double_submit_deadline at time zone 'Asia/Seoul')::date + 1)::timestamp at time zone 'Asia/Seoul')
        end as training_at
      from public.v_reflections r
    ), overdue as (
      select distinct d.core_student_id from deadlines d
      where d.training_at >= greatest(timestamptz '2026-11-16 00:00+09', period.week_start::timestamp at time zone 'Asia/Seoul')
        and d.training_at <= period.closes_at
        and (not d.submitted or d.submitted_at > d.double_submit_deadline)
    )
    select period.week_start, s.core_student_id, s.grade, s.homeroom, s.name, coalesce(p.net, 0),
      array_remove(array[
        case when p.net <= -8 then '주간 상벌NET -8점 이하' end,
        case when s.grade between 1 and 6 and o.core_student_id is not null then '2배 반성문 기한 내 미제출' end,
        case when s.grade between 1 and 6 and p.penalty_incident_count >= 3
          and period.week_start >= date '2026-12-07' then '주간 벌점 부여 3회 이상' end
      ], null)
    from public.v_discipline_students s
    left join scores p on p.core_student_id = s.core_student_id
    left join overdue o on o.core_student_id = s.core_student_id
    where p.net <= -8 or (s.grade between 1 and 6 and (
      o.core_student_id is not null
      or (p.penalty_incident_count >= 3 and period.week_start >= date '2026-12-07')
    ));

    insert into discipline.seondo_closures (kind, period_start, closes_at, finalized_at)
    values ('WEEKLY', period.week_start, period.closes_at, p_now);
  end loop;

  for period in
    select s.month_start,
      (((s.month_start + interval '1 month')::date - 1 + time '23:59') at time zone 'Asia/Seoul') as closes_at
    from (
      select series.d::date as month_start from generate_series(
        date_trunc('month', policy_start at time zone 'Asia/Seoul'),
        date_trunc('month', p_now at time zone 'Asia/Seoul'), interval '1 month'
      ) series(d)
    ) s
    where s.month_start < date '2026-12-01'
      and (((s.month_start + interval '1 month')::date - 1 + time '23:59') at time zone 'Asia/Seoul') <= p_now
      and not exists (select from discipline.seondo_closures c where c.kind = 'MONTHLY' and c.period_start = s.month_start)
      and (s.month_start <> date '2026-11-01' or exists (
        select 1 from discipline.seondo_legacy_review approval
        where approval.month_start = date '2026-11-01' and approval.approved_at is not null
      ))
    order by s.month_start
  loop
    insert into discipline.seondo_monthly_committee (month_start, core_student_id, grade, homeroom, student_name, training_count)
    select period.month_start, s.core_student_id, s.grade, s.homeroom, s.name, count(*)::integer
    from discipline.seondo_weekly_training t join public.v_discipline_students s on s.core_student_id = t.core_student_id
    where t.week_start + 6 >= period.month_start and t.week_start + 6 < period.month_start + interval '1 month'
      and s.grade between 7 and 12
    group by s.core_student_id, s.grade, s.homeroom, s.name
    having count(*) >= 3;

    insert into discipline.seondo_closures (kind, period_start, closes_at, finalized_at)
    values ('MONTHLY', period.month_start, period.closes_at, p_now);
  end loop;

  insert into discipline.seondo_committee_inbox (month_start, user_id, delivered_at)
  select c.period_start, r.user_id, p_now
  from discipline.seondo_closures c cross join discipline.seondo_committee_recipients r
  where c.kind = 'MONTHLY' and c.period_start >= date_trunc('month', p_now at time zone 'Asia/Seoul')::date - interval '1 month'
  on conflict do nothing;
end;
$function$;

create or replace view public.v_student_summary with (security_invoker = true) as
WITH policy AS (
         SELECT (EXISTS ( SELECT
                   FROM discipline.seondo_policy
                  WHERE seondo_policy.starts_at <= now())) AS active,
            ( SELECT max(seondo_closures.period_start) AS max
                   FROM discipline.seondo_closures
                  WHERE seondo_closures.kind = 'WEEKLY'::text) AS latest_week,
            ( SELECT max(seondo_closures.period_start) AS max
                   FROM discipline.seondo_closures
                  WHERE seondo_closures.kind = 'MONTHLY'::text) AS latest_month
        ), month_counts AS (
         SELECT seondo_weekly_training.core_student_id,
            count(*)::integer AS training_count
           FROM discipline.seondo_weekly_training
          WHERE seondo_weekly_training.is_confirmed
            AND private.training_month(seondo_weekly_training.week_start) = date_trunc('month'::text, private.kst_today()::timestamp without time zone)
          GROUP BY seondo_weekly_training.core_student_id
        )
 SELECT s.id,
    s.name,
    s.grade,
    s.created_at,
    s.updated_at,
    s.positive_points,
    s.negative_points,
    s.weekly_penalty_points,
    s.monthly_penalty_points,
    s.weekly_record_count,
    s.punishment,
        CASE
            WHEN p.active THEN array_remove(array_remove(s.statuses, '체력훈련 대상'::text), '징계위원회 대상'::text) || array_remove(ARRAY[
            CASE
                WHEN w.core_student_id IS NOT NULL OR (p.latest_week IS NULL AND s.physical_training_required) THEN '체력훈련 대상'::text
                ELSE NULL::text
            END,
            CASE
                WHEN m.core_student_id IS NOT NULL THEN '징계위원회 대상'::text
                ELSE NULL::text
            END], NULL::text)
            ELSE s.statuses
        END AS statuses,
    s.core_student_id,
    s.student_no,
    s.homeroom,
    s.weekly_positive_points,
    s.weekly_net_penalty_points,
        CASE
            WHEN p.active THEN w.core_student_id IS NOT NULL OR (p.latest_week IS NULL AND s.physical_training_required)
            ELSE s.physical_training_required
        END AS physical_training_required,
    s.settlement_period_id,
    s.settlement_period_label,
    s.settlement_starts_on,
    s.settlement_positive_points,
    s.settlement_penalty_points,
    s.settlement_net_penalty_points,
        CASE
            WHEN p.active THEN COALESCE(mc.training_count, 0)
            ELSE s.physical_training_weeks
        END AS physical_training_weeks,
        CASE
            WHEN p.active THEN m.core_student_id IS NOT NULL
            ELSE s.committee_required
        END AS committee_required,
        CASE
            WHEN p.active THEN COALESCE(w.reasons, ARRAY[]::text[])
            ELSE s.physical_training_reasons
        END AS physical_training_reasons
   FROM v_student_summary_core_shadow s
     CROSS JOIN policy p
     LEFT JOIN discipline.seondo_weekly_training w ON w.week_start = p.latest_week AND w.core_student_id = s.core_student_id
     LEFT JOIN discipline.seondo_monthly_committee m ON m.month_start = p.latest_month AND m.core_student_id = s.core_student_id
     LEFT JOIN month_counts mc ON mc.core_student_id = s.core_student_id;

create or replace function private.get_seondo_settlements(p_kind text, p_period date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  lead boolean := coalesce(private.current_admin_is_lead(), false);
  result jsonb;
begin
  if auth.uid() is null or p_kind not in ('WEEKLY','MONTHLY') or p_kind is null
    or not (lead or (p_kind = 'MONTHLY' and exists (
      select from discipline.seondo_committee_recipients r where r.user_id = auth.uid()
    ))) then
    raise exception '결산 조회 권한이 필요합니다.';
  end if;

  select jsonb_build_object('period_start', c.period_start, 'closes_at', c.closes_at,
     'delivered_at', i.delivered_at,
     'students', case when p_kind = 'WEEKLY' then coalesce((
      select jsonb_agg(jsonb_build_object('name', t.student_name, 'grade', t.grade, 'homeroom', t.homeroom,
        'net', t.weekly_net, 'reasons', t.reasons, 'confirmed', t.is_confirmed) order by t.grade, t.homeroom, t.student_name)
      from discipline.seondo_weekly_training t where t.week_start = c.period_start
     ), '[]'::jsonb) else coalesce((
      select jsonb_agg(jsonb_build_object('name', m.student_name, 'grade', m.grade, 'homeroom', m.homeroom,
        'count', m.training_count) order by m.grade, m.homeroom, m.student_name)
      from discipline.seondo_monthly_committee m where m.month_start = c.period_start
     ), '[]'::jsonb) end)
  into result
  from discipline.seondo_closures c
  left join discipline.seondo_committee_inbox i on i.month_start = c.period_start and i.user_id = auth.uid()
  where c.kind = p_kind and (p_period is null or c.period_start =
    date_trunc(case when p_kind = 'WEEKLY' then 'week' else 'month' end, p_period::timestamp)::date)
    and (lead or i.user_id is not null)
  order by c.period_start desc limit 1;

  return result;
end;
$$;

create function private.training_grade_in_scope(p_grade integer)
returns boolean language sql stable set search_path = '' as $$
  select case private.current_admin_scope()
    when 'ALL' then p_grade between 1 and 12
    when 'ELEMENTARY' then p_grade between 1 and 6
    when 'MIDDLE' then p_grade between 7 and 8
    when 'HIGH' then p_grade between 9 and 12
    else false end
$$;

-- Include empty weeks. December 2026 also carries the grandfathered Nov 30 week.
create function private.training_month_ready(p_month date)
returns boolean language sql stable set search_path = '' as $$
  select p_month >= date '2026-12-01'
    and private.kst_today() > date_trunc('week', p_month + interval '1 month - 1 day')::date + 6
    and not exists (
      select from generate_series(date_trunc('week', p_month::timestamp),
        p_month + interval '1 month - 1 day', interval '7 days') w(d)
      where private.training_month(w.d::date) = p_month
        and not exists (select from discipline.seondo_closures c
          where c.kind = 'WEEKLY' and c.period_start = w.d::date)
    )
$$;

create function private.seondo_training_review(p_week date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  selected_week date;
  month_start date;
  closed boolean;
begin
  if auth.uid() is null or private.current_admin_role() is distinct from 'SEONDO' then
    raise exception '선도부 권한이 필요합니다.';
  end if;
  select max(period_start) into selected_week from discipline.seondo_closures
  where kind = 'WEEKLY' and (p_week is null or period_start = p_week);
  if selected_week is null then return null; end if;
  month_start := private.training_month(selected_week);
  select exists (select from discipline.seondo_closures where kind = 'MONTHLY' and period_start = month_start) into closed;
  return jsonb_build_object(
    'week', selected_week, 'month', month_start, 'month_closed', closed,
    'editable', selected_week >= date '2026-12-07' and not closed,
    'can_close', coalesce(private.current_admin_is_lead(), false) and not closed and private.training_month_ready(month_start),
    'weeks', (select jsonb_agg(period_start order by period_start desc) from discipline.seondo_closures where kind = 'WEEKLY'),
    'month_pending', case when private.current_admin_is_lead() then
      (select count(*) from discipline.seondo_weekly_training t where private.training_month(t.week_start) = month_start and not t.is_confirmed) end,
    'students', coalesce((select jsonb_agg(jsonb_build_object(
      'id', t.core_student_id, 'name', t.student_name, 'grade', t.grade, 'homeroom', t.homeroom,
      'net', t.weekly_net, 'reasons', t.reasons, 'confirmed', t.is_confirmed, 'revision', t.review_revision)
      order by t.grade, t.homeroom, t.student_name, t.core_student_id)
      from discipline.seondo_weekly_training t where t.week_start = selected_week
        and private.training_grade_in_scope(t.grade)), '[]'::jsonb)
  );
end $$;

create function private.seondo_set_training_confirmation(p_week date, p_student uuid, p_confirm boolean, p_revision integer)
returns void language plpgsql security definer set search_path = '' as $$
declare
  candidate discipline.seondo_weekly_training%rowtype;
begin
  if auth.uid() is null or private.current_admin_role() is distinct from 'SEONDO' then
    raise exception '선도부 권한이 필요합니다.';
  end if;
  -- Use the scheduler's lock for manual decisions and month close as well.
  perform 1 from discipline.seondo_policy where singleton for update;
  if p_week < date '2026-12-07' or p_confirm is null or not exists
    (select from discipline.seondo_closures where kind = 'WEEKLY' and period_start = p_week)
    or exists (select from discipline.seondo_closures where kind = 'MONTHLY' and period_start = private.training_month(p_week)) then
    raise exception '변경할 수 없는 결산 기간입니다.';
  end if;
  select * into candidate from discipline.seondo_weekly_training
    where week_start = p_week and core_student_id = p_student and private.training_grade_in_scope(grade) for update;
  if not found then raise exception '담당 범위의 체력훈련 후보를 선택하세요.'; end if;
  if candidate.is_confirmed = p_confirm then return; end if;
  if candidate.review_revision is distinct from p_revision then raise exception '변경된 기록입니다. 다시 확인해 주세요.'; end if;
  update discipline.seondo_weekly_training set confirmed_at = case when p_confirm then now() end,
    review_revision = review_revision + 1 where week_start = p_week and core_student_id = p_student;
  insert into discipline.audit_logs(actor_user_id, action, entity_type, entity_id, before_data, after_data)
  values (auth.uid(), 'UPDATE', 'seondo_weekly_training', p_week::text || '/' || p_student::text,
    jsonb_build_object('confirmed', candidate.is_confirmed), jsonb_build_object('confirmed', p_confirm));
end $$;

create function private.seondo_close_training_month(p_month date)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or private.current_admin_role() is distinct from 'SEONDO'
    or not coalesce(private.current_admin_is_lead(),false) then raise exception '선도부장 권한이 필요합니다.'; end if;
  if p_month is null or p_month < date '2026-12-01' or extract(day from p_month) <> 1 then
    raise exception '결산 월을 확인해 주세요.';
  end if;
  perform 1 from discipline.seondo_policy where singleton for update;
  if exists (select from discipline.seondo_closures where kind = 'MONTHLY' and period_start = p_month) then return; end if;
  if not private.training_month_ready(p_month) then raise exception '마지막 주의 주간 결산이 끝나야 마감할 수 있습니다.'; end if;

  -- Freeze the identity and class from the last qualifying weekly snapshot.
  insert into discipline.seondo_monthly_committee(month_start, core_student_id, grade, homeroom, student_name, training_count)
  select distinct on (core_student_id) p_month, core_student_id, grade, homeroom, student_name, training_count
  from (
    select t.*, count(*) over (partition by core_student_id)::integer as training_count
    from discipline.seondo_weekly_training t
    where private.training_month(t.week_start) = p_month and t.grade between 7 and 12 and t.is_confirmed
  ) eligible where training_count >= 3 order by core_student_id, week_start desc;
  insert into discipline.seondo_closures(kind, period_start, closes_at, finalized_at) values ('MONTHLY', p_month, now(), now());
  insert into discipline.seondo_committee_inbox(month_start, user_id, delivered_at)
    select p_month, user_id, now() from discipline.seondo_committee_recipients on conflict do nothing;
  insert into discipline.audit_logs(actor_user_id, action, entity_type, entity_id, after_data)
    values (auth.uid(),'INSERT','seondo_training_month',p_month::text,jsonb_build_object('closed',true));
end $$;

create function public.seondo_training_review(p_week date default null) returns jsonb
language sql stable security invoker set search_path = '' as $$ select private.seondo_training_review(p_week) $$;
create function public.seondo_set_training_confirmation(p_week date, p_student uuid, p_confirm boolean, p_revision integer) returns void
language sql security invoker set search_path = '' as $$ select private.seondo_set_training_confirmation(p_week,p_student,p_confirm,p_revision) $$;
create function public.seondo_close_training_month(p_month date) returns void
language sql security invoker set search_path = '' as $$ select private.seondo_close_training_month(p_month) $$;

revoke all on function private.training_month(date), private.training_grade_in_scope(integer), private.training_month_ready(date),
  private.seondo_training_review(date), private.seondo_set_training_confirmation(date,uuid,boolean,integer), private.seondo_close_training_month(date),
  public.seondo_training_review(date), public.seondo_set_training_confirmation(date,uuid,boolean,integer), public.seondo_close_training_month(date)
  from public, anon, authenticated;
grant execute on function private.training_month(date) to authenticated, service_role;
grant execute on function private.seondo_training_review(date), private.seondo_set_training_confirmation(date,uuid,boolean,integer),
  private.seondo_close_training_month(date), public.seondo_training_review(date),
  public.seondo_set_training_confirmation(date,uuid,boolean,integer), public.seondo_close_training_month(date) to authenticated;
