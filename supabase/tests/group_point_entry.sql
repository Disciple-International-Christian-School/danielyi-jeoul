-- Group merit/demerit regression. All synthetic writes roll back.
-- Run against the complete schema as an active lead SEONDO account.
begin;

select set_config(
  'request.jwt.claim.sub',
  (select user_id::text from public.admins where role='SEONDO' and is_active and is_lead order by id limit 1),
  true
);
set local role authenticated;

do $test$
declare
  v_grade int;
  v_homeroom text;
  v_students uuid[];
  v_request uuid := gen_random_uuid();
  v_count int;
  v_saved int;
begin
  select grade, homeroom, array_agg(core_student_id order by core_student_id)
  into v_grade, v_homeroom, v_students
  from public.v_discipline_students
  where homeroom is not null
  group by grade, homeroom
  order by count(*), grade, homeroom
  limit 1;

  if cardinality(v_students) is null or cardinality(v_students) = 0 then
    raise exception 'An active homeroom is required';
  end if;

  v_count := public.create_group_point_once(
    v_grade, v_homeroom, v_students, 'POSITIVE',
    'GROUP-MERIT-ROLLBACK', 2, private.kst_today(), v_request
  );
  if v_count <> cardinality(v_students) then
    raise exception 'Group merit count mismatch';
  end if;

  select count(*) into v_saved
  from public.point_records
  where created_by = auth.uid()
    and item = 'GROUP-MERIT-ROLLBACK'
    and type = 'POSITIVE'
    and recorded_at = private.kst_today();
  if v_saved <> cardinality(v_students) then
    raise exception 'Group merit rows missing';
  end if;

  perform public.create_group_point_once(
    v_grade, v_homeroom, v_students, 'POSITIVE',
    'GROUP-MERIT-ROLLBACK', 2, private.kst_today(), v_request
  );
  select count(*) into v_saved
  from public.point_records
  where created_by = auth.uid()
    and item = 'GROUP-MERIT-ROLLBACK'
    and type = 'POSITIVE'
    and recorded_at = private.kst_today();
  if v_saved <> cardinality(v_students) then
    raise exception 'Group merit retry was not idempotent';
  end if;

  if exists (
    select 1
    from public.reflection_records r
    join public.point_records p on p.id = r.point_record_id
    where p.created_by = auth.uid() and p.item = 'GROUP-MERIT-ROLLBACK'
  ) then
    raise exception 'Merit records must not create reflections';
  end if;
end
$test$;

reset role;
select 'group merit write and retry passed; all rows roll back' result;
rollback;
