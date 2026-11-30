-- Disposable fixture only. Tests the allocator used by live previews and print cutoffs.
begin;

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000100', true);
select set_config('test.role', 'lead', true);
select set_config('test.today', '2026-11-30', true);
insert into auth.users values ('00000000-0000-4000-8000-000000000100');
insert into public.admins values ('00000000-0000-4000-8000-000000000100', true, 'SEONDO');
insert into core.students (id)
select ('00000000-0000-4000-8000-00000000000' || n)::uuid from generate_series(1, 5) n;
insert into public.students (id, core_student_id, grade, name, homeroom)
select n, ('00000000-0000-4000-8000-00000000000' || n)::uuid, 8, 'Synthetic ' || n, 'G8'
from generate_series(1, 5) n;
insert into discipline.seondo_policy (starts_at) values ('2026-11-18 00:00+09');

insert into public.point_records (id, core_student_id, recorded_at, created_at, points, type, item)
select x.id, s.core_student_id, x.occurs_on::date, x.entered_at::timestamptz, x.points, x.kind, x.reason
from (values
  (101, 1, '2026-11-30', '2026-11-30 07:00+09', 4, 'POSITIVE', 'Merit entered first'),
  (102, 1, '2026-11-30', '2026-11-30 08:00+09', 3, 'NEGATIVE', 'Small penalty'),
  (103, 1, '2026-11-30', '2026-11-30 09:00+09', 4, 'NEGATIVE', 'Large penalty'),
  (201, 2, '2026-11-30', '2026-11-30 09:30+09', 4, 'POSITIVE', 'Merit entered last'),
  (202, 2, '2026-11-30', '2026-11-30 08:00+09', 3, 'NEGATIVE', 'Small penalty'),
  (203, 2, '2026-11-30', '2026-11-30 09:00+09', 4, 'NEGATIVE', 'Large penalty'),
  (301, 3, '2026-11-30', '2026-11-27 12:00+09', 5, 'NEGATIVE', 'Scheduled penalty'),
  (302, 3, '2026-11-30', '2026-11-30 08:00+09', 2, 'POSITIVE', 'Merit on scheduled day'),
  (303, 3, '2026-11-30', '2026-11-30 10:00+09', 3, 'POSITIVE', 'Merit at the print cutoff'),
  (304, 3, '2026-12-01', '2026-12-01 08:00+09', 4, 'NEGATIVE', 'Next day penalty'),
  (401, 4, '2026-11-27', '2026-11-27 08:00+09', 3, 'NEGATIVE', 'Earlier occurrence'),
  (402, 4, '2026-11-27', '2026-11-27 09:00+09', 3, 'POSITIVE', 'Merit under the earlier rule'),
  (501, 5, '2026-11-30', '2026-11-30 07:00+09', 2, 'NEGATIVE', 'Different-day penalty'),
  (502, 5, '2026-12-01', '2026-12-01 07:00+09', 2, 'POSITIVE', 'Later occurrence merit')
) x(id, student_id, occurs_on, entered_at, points, kind, reason)
join public.students s on s.id = x.student_id;

insert into public.reflection_records (id, point_record_id, due_at, submission_deadline)
select p.id, p.id, (p.recorded_at + time '17:00') at time zone 'Asia/Seoul', p.recorded_at
from public.point_records p where p.type = 'NEGATIVE';

do $$
begin
  if exists (select from private.seondo_open_notice('2026-11-29 23:59+09') where reflection_id = 301)
    or not exists (select from private.seondo_open_notice('2026-11-30 00:01+09')
      where reflection_id = 301 and pages = 5) then
    raise exception 'Scheduled penalty entered the live queue before its KST occurrence day';
  end if;

  if (select array_agg(pages order by reflection_id)
      from private.seondo_calculate_notice('2026-11-18 00:00+09', '2026-11-30 10:00+09'))
      is distinct from array[0, 3, 0, 3, 3, 3, 2] then
    raise exception 'Same-day entry orders, scheduled penalty, or earlier-rule eligibility diverged';
  end if;

  if (select pages from private.seondo_calculate_notice(
        '2026-11-18 00:00+09', '2026-12-01 09:00+09') where reflection_id = 501)
      is distinct from 2 then
    raise exception 'A later occurrence merit changed an earlier occurrence penalty';
  end if;

  if exists (select from discipline.seondo_merit_allocations) then
    raise exception 'A live preview persisted merit allocations';
  end if;
end;
$$;

select private.seondo_notice_action_at(false, '2026-11-30 10:00+09');
select private.seondo_notice_action_at(true, '2026-11-30 10:01+09');
select private.seondo_notice_action_at(false, '2026-12-01 10:00+09');

do $$
begin
  if (select array_agg(pages order by reflection_id) from discipline.seondo_notice_entries e
      join discipline.seondo_notice_batches b on b.id = e.batch_id where b.notice_day = '2026-11-30')
      is distinct from array[0, 3, 0, 3, 3, 3, 2] then
    raise exception 'Print cutoff differed from preview or a frozen page count changed';
  end if;

  if (select array_agg(merit_id order by merit_id) from discipline.seondo_merit_allocations
      where reflection_id = 301) is distinct from array[302]
    or (select array_agg(points order by merit_id, reflection_id)
      from discipline.seondo_merit_allocations) is distinct from array[3, 1, 3, 1, 2, 3]
    or not exists (select from discipline.seondo_notice_entries where reflection_id = 304 and pages = 1) then
    raise exception 'Spent merits were reused or the merit received at cutoff was not carried forward';
  end if;
end;
$$;

rollback;
