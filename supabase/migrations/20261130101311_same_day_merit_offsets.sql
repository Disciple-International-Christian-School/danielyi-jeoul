-- Allow same-occurrence-day merit offsets in the shared preview and cutoff calculation.
-- The effective timestamp still controls when scheduled records enter the calculation.
create or replace function private.seondo_calculate_notice(p_start timestamptz, p_cutoff timestamptz)
returns table(
  reflection_id integer, point_record_id integer, core_student_id uuid,
  student_id integer, student_name text, grade integer, homeroom text,
  item text, occurred_on date, points integer, pages integer,
  due_at timestamptz, allocations jsonb
)
language plpgsql stable set search_path = '' as $function$
declare
  penalty record;
  credit record;
  used_merits jsonb := '{}'::jsonb;
  used_here integer;
  applied integer;
  pages_left integer;
  result_allocations jsonb;
begin
  for penalty in
    select r.id as reflection_id, p.id as point_record_id, p.points,
      p.item, p.recorded_at, p.core_student_id, r.due_at as original_due_at,
      greatest(p.created_at, p.recorded_at::timestamp at time zone 'Asia/Seoul') as effective_at,
      s.legacy_student_id, s.grade, s.homeroom, s.name
    from public.point_records p
    join public.reflection_records r on r.point_record_id = p.id
    join public.v_discipline_students s on s.core_student_id = p.core_student_id
    where p.type = 'NEGATIVE'
      and p.deleted_at is null and p.superseded_by_import_id is null
      and not r.submitted
      and not exists (
        select 1 from discipline.seondo_notice_entries e
        where e.reflection_id = r.id and not e.is_double
      )
      and greatest(p.created_at, p.recorded_at::timestamp at time zone 'Asia/Seoul') >= p_start
      and greatest(p.created_at, p.recorded_at::timestamp at time zone 'Asia/Seoul') < p_cutoff
    order by p.core_student_id, p.points, p.created_at, p.id
  loop
    pages_left := penalty.points;
    result_allocations := '[]'::jsonb;
    for credit in
      select m.id, m.points - private.seondo_merit_allocated(m.id) as available
      from public.point_records m
      where m.core_student_id = penalty.core_student_id and m.type = 'POSITIVE'
        and m.deleted_at is null and m.superseded_by_import_id is null
        and greatest(m.created_at, m.recorded_at::timestamp at time zone 'Asia/Seoul') >= p_start
        and greatest(m.created_at, m.recorded_at::timestamp at time zone 'Asia/Seoul') < p_cutoff
        and (
          -- Same occurrence date qualifies in either entry order from the rule change onward.
          (penalty.recorded_at >= date '2026-11-30' and m.recorded_at = penalty.recorded_at)
          or (
            greatest(m.created_at, m.recorded_at::timestamp at time zone 'Asia/Seoul') <= penalty.effective_at
            and private.seondo_merit_valid(
              (greatest(m.created_at, m.recorded_at::timestamp at time zone 'Asia/Seoul')
                 at time zone 'Asia/Seoul')::date,
              (penalty.effective_at at time zone 'Asia/Seoul')::date
            )
          )
        )
      order by greatest(m.created_at, m.recorded_at::timestamp at time zone 'Asia/Seoul'), m.id
    loop
      exit when pages_left = 0;
      used_here := coalesce((used_merits->>(credit.id::text))::integer, 0);
      applied := least(pages_left, greatest(credit.available - used_here, 0));
      if applied > 0 then
        used_merits := jsonb_set(used_merits, array[credit.id::text], to_jsonb(used_here + applied), true);
        result_allocations := result_allocations || jsonb_build_array(
          jsonb_build_object('merit_id', credit.id, 'points', applied));
        pages_left := pages_left - applied;
      end if;
    end loop;

    reflection_id := penalty.reflection_id;
    point_record_id := penalty.point_record_id;
    core_student_id := penalty.core_student_id;
    student_id := penalty.legacy_student_id;
    student_name := penalty.name;
    grade := penalty.grade;
    homeroom := penalty.homeroom;
    item := penalty.item;
    occurred_on := penalty.recorded_at;
    points := penalty.points;
    pages := pages_left;
    due_at := penalty.original_due_at;
    allocations := result_allocations;
    return next;
  end loop;
end;
$function$;
