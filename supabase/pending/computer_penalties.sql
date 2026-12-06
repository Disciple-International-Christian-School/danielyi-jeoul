-- Proposed discipline migration. Promote with the live version at rollout.
-- An active personal profile grants access through the existing admin role helpers.
-- Validate existing rows too, so an already misissued account requires review before rollout.
alter table public.admins add constraint admins_no_active_computer_identity check (
  not is_active or (
    lower(btrim(login_id)) not in ('computer-monitor', 'comroom')
    and regexp_replace(display_name, '[[:space:]]+', '', 'g') not in ('컴감', '컴퓨터감독')
  )
);

create table public.computer_supervisors (
  id integer primary key default 1 check (id = 1),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  is_active boolean not null default true,
  must_change_password boolean not null default true,
  last_password_changed_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.computer_supervisors enable row level security;
revoke all on public.computer_supervisors from public, anon, authenticated;
grant select, update(is_active) on public.computer_supervisors to authenticated;
grant select, insert, update on public.computer_supervisors to service_role;
create policy supervisor_profile_read on public.computer_supervisors for select to authenticated
  using (user_id = (select auth.uid()) or (select private.current_admin_is_lead()));
create policy supervisor_profile_manage on public.computer_supervisors for update to authenticated
  using ((select private.current_admin_is_lead())) with check ((select private.current_admin_is_lead()));

-- The Auth user owns exactly one kind of console profile, regardless of its display name.
create function private.enforce_computer_role_separation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 0));
  if tg_table_name = 'admins' then
    if exists (select from public.computer_supervisors where user_id = new.user_id) then
      raise exception '컴감 계정에는 일반 관리자 역할을 부여할 수 없습니다.' using errcode='23514';
    end if;
  elsif exists (select from public.admins where user_id = new.user_id) then
    raise exception '일반 관리자 계정에는 컴감 역할을 부여할 수 없습니다.' using errcode='23514';
  end if;
  return new;
end $$;
revoke all on function private.enforce_computer_role_separation() from public, anon, authenticated;
create trigger separate_computer_role before insert or update of user_id on public.admins
  for each row execute function private.enforce_computer_role_separation();
create trigger separate_admin_role before insert or update of user_id on public.computer_supervisors
  for each row execute function private.enforce_computer_role_separation();

create function public.register_computer_supervisor(p_user_id uuid) returns integer
language plpgsql security definer set search_path = '' as $$
begin
  if private.current_admin_is_lead() is not true then raise exception '선도부장 권한이 필요합니다.' using errcode='42501'; end if;
  if not exists (select from auth.users where id = p_user_id and email = 'computer-monitor@scale.dics.kr') then
    raise exception '컴감 전용 Auth 계정이 필요합니다.';
  end if;
  insert into public.computer_supervisors (user_id) values (p_user_id);
  return 1;
end $$;
revoke all on function public.register_computer_supervisor(uuid) from public, anon;
grant execute on function public.register_computer_supervisor(uuid) to authenticated;

create function private.is_computer_supervisor() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select from public.computer_supervisors
    where user_id = auth.uid() and is_active and not must_change_password)
$$;

create table private.computer_penalty_rules (
  number integer primary key,
  title text not null,
  points integer not null check (points > 0),
  requires_prior_warning boolean not null default false
);
alter table private.computer_penalty_rules enable row level security;
insert into private.computer_penalty_rules values
  (1, '교내 공용 컴퓨터 사용 후 개인 계정에서 로그아웃하지 않은 경우', 5, false),
  (2, '컴퓨터 사용 후 자리 및 주변 환경을 정돈하지 않은 경우', 5, false),
  (3, '지정된 PC가 아닌 다른 PC를 무단으로 사용한 경우', 5, false),
  (4, '사용기록표를 판독하기 어려운 글씨로 작성한 경우', 5, false),
  (5, '사용기록표에 기재한 사용 목적과 다르게 컴퓨터를 사용한 경우', 5, false),
  (6, '사용기록표를 작성하지 않거나 필수 기재 사항을 누락한 경우', 5, false),
  (7, '기안서에 기재한 사용 목적과 다르게 컴퓨터를 사용한 경우', 5, false),
  (8, '컴퓨터실 내에서 소란을 피운 경우', 5, true),
  (9, '물을 제외한 음식물 및 음료를 컴퓨터실에 반입한 경우', 5, false),
  (10, 'MP3 파일 다운로드용으로 지정된 노트북을 정해진 목적 외의 용도로 사용한 경우', 5, false),
  (11, '야간자습 시간 중 정당한 사유 및 허가 없이 컴퓨터실에 출입한 경우', 5, false),
  (12, '공용 PC의 배경화면, 테마 등 개인설정을 임의로 변경하는 경우', 5, false),
  (13, '관리자 허가 없이 무단으로 프로그램이나 앱을 설치하는 경우', 5, false),
  (14, '부정한 방법으로 어깨너머 보기(엿보기), 화면 캡처, 비밀번호 보기 기능 클릭 등의 방법으로 공용 PC 비밀번호를 탈취하거나 유출한 경우', 7, false),
  (15, '사전에 컴퓨터 기안서를 작성·제출하지 않고 컴퓨터를 사용한 경우', 7, false),
  (16, '사전에 인터넷 사용 기안서를 작성·제출하지 않고 인터넷을 사용한 경우', 7, false),
  (17, '공용 컴퓨터를 사용하여 교내 구성원과 Google Chat, 이메일 또는 이에 준하는 소통 수단을 이용하여 사적인 대화나 잡담을 한 경우', 7, false),
  (18, '부모님, 자퇴생, 교외 지인 등 교외 인원과 이메일, Google Chat 또는 이에 준하는 소통 수단을 이용하여 연락한 경우', 7, false),
  (19, '학교 내 공용 컴퓨터(카페 컴퓨터, 교실 내 교사용 컴퓨터, 미디어부 편집용 컴퓨터 등)를 허가 없이, 또는 지정된 사용 목적 외의 용도로 사용한 경우', 8, false),
  (20, '감독자의 정당한 지도 및 지시에 불응한 경우', 10, false),
  (25, 'YouTube, 드라마, 웹툰, 웹드라마, 웹소설 시청·열람 또는 불건전한 인터넷 검색 등 학업과 무관한 목적으로 인터넷을 사용한 경우', 8, false);

create table private.computer_penalty_requests (
  id uuid primary key,
  actor uuid not null,
  core_student_id uuid not null references core.students(id),
  student_name text not null,
  homeroom text not null,
  rule_numbers integer[] not null,
  descriptions text[] not null,
  total integer not null check (total > 0),
  entered_at timestamptz not null,
  scheduled_on date not null,
  cancelled_at timestamptz,
  posted_at timestamptz,
  failed_at timestamptz,
  failure_code text,
  unique (id, core_student_id, total)
);
alter table private.computer_penalty_requests enable row level security;
revoke all on private.computer_penalty_rules, private.computer_penalty_requests from public, anon, authenticated;
create index computer_penalties_due on private.computer_penalty_requests(scheduled_on, entered_at)
  where cancelled_at is null and posted_at is null;

-- One incident produces one ledger entry and follows the same downstream discipline rules.
-- All 21 rules together exceed the ordinary 100-point entry limit.
alter table public.point_records
  add column computer_penalty_id uuid unique,
  add foreign key (computer_penalty_id, core_student_id, points)
    references private.computer_penalty_requests(id, core_student_id, total),
  drop constraint point_records_points_check,
  add constraint point_records_points_check check (
    points between 1 and 100 or (computer_penalty_id is not null and type = 'NEGATIVE'
      and source_type = 'SYSTEM' and points between 101 and 126)
  );

create function public.computer_penalty_rules() returns table(number integer, title text, points integer)
language sql stable security definer set search_path = '' as $$
  select r.number, r.title, r.points from private.computer_penalty_rules r
  where (select private.is_computer_supervisor()) order by r.number
$$;
create function public.computer_penalty_students() returns table(id uuid, name text, grade integer, homeroom text)
language sql stable security definer set search_path = '' as $$
  select s.student_id, s.name::text, s.grade, s.homeroom::text from public.v_core_current_students s
  where (select private.is_computer_supervisor()) and s.grade between 7 and 12
  order by s.grade, s.homeroom, s.name, s.student_id
$$;

create function public.submit_computer_penalty(p_id uuid, p_student uuid, p_rules integer[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  nums integer[];
  labels text[];
  score integer;
  existing private.computer_penalty_requests%rowtype;
  entered timestamptz;
begin
  if not private.is_computer_supervisor() then raise exception '컴감 권한이 필요합니다.' using errcode='42501'; end if;
  select array_agg(number order by number), array_agg(title order by number), sum(points)
    into nums, labels, score from private.computer_penalty_rules where number = any(p_rules);
  if p_id is null or nums is null or cardinality(nums) <> cardinality(p_rules) then
    raise exception '유효한 컴퓨터 규정을 중복 없이 선택해주세요.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
  select * into existing from private.computer_penalty_requests where id = p_id;
  if found then
    if (existing.actor, existing.core_student_id, existing.rule_numbers)
      is distinct from (auth.uid(), p_student, nums) then raise exception '요청 정보가 일치하지 않습니다.'; end if;
    return;
  end if;
  lock table discipline.seondo_holidays in share mode;
  entered := clock_timestamp();
  insert into private.computer_penalty_requests
    (id, actor, core_student_id, student_name, homeroom, rule_numbers, descriptions, total, entered_at, scheduled_on)
  select p_id, auth.uid(), s.id, s.name, s.homeroom, nums, labels, score, entered,
    private.seondo_following_school_day((entered at time zone 'Asia/Seoul')::date, 1)
  from public.computer_penalty_students() s where s.id = p_student;
  if not found then raise exception '중·고등 재학생을 선택해주세요.'; end if;
end $$;

create function public.computer_penalty_history(p_pending boolean default true)
returns table(id uuid, student_name text, homeroom text, rule_numbers integer[], descriptions text[],
  total integer, entered_at timestamptz, scheduled_on date, posted_at timestamptz, cancelled_at timestamptz, failed boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_computer_supervisor() and private.current_admin_role() is distinct from 'SEONDO' then
    raise exception '컴감 또는 선도부 권한이 필요합니다.' using errcode='42501';
  end if;
  return query select r.id, r.student_name, r.homeroom, r.rule_numbers, r.descriptions, r.total,
    r.entered_at, r.scheduled_on, r.posted_at, r.cancelled_at, r.failed_at is not null
  from private.computer_penalty_requests r
  where not p_pending or (r.posted_at is null and r.cancelled_at is null)
  order by r.entered_at desc, r.id;
end $$;

create function public.cancel_computer_penalty(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_computer_supervisor() then raise exception '컴감 권한이 필요합니다.' using errcode='42501'; end if;
  update private.computer_penalty_requests set cancelled_at = coalesce(cancelled_at, clock_timestamp())
    where id = p_id and actor = auth.uid() and posted_at is null
      and (entered_at at time zone 'Asia/Seoul')::date = (clock_timestamp() at time zone 'Asia/Seoul')::date;
  if not found then raise exception '오늘 입력한 대기 기록만 취소할 수 있습니다.'; end if;
end $$;

create function private.reschedule_computer_penalties() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update private.computer_penalty_requests set scheduled_on =
    private.seondo_following_school_day((entered_at at time zone 'Asia/Seoul')::date, 1)
  where posted_at is null and cancelled_at is null;
  return null;
end $$;
create trigger computer_penalties_calendar after insert or update or delete or truncate on discipline.seondo_holidays
  for each statement execute function private.reschedule_computer_penalties();

create function private.post_computer_penalties() returns void
language plpgsql security definer set search_path = '' as $$
declare
  r private.computer_penalty_requests%rowtype;
  posted timestamptz;
  label text;
begin
  lock table discipline.seondo_holidays in share mode;
  for r in select * from private.computer_penalty_requests
    where scheduled_on <= (clock_timestamp() at time zone 'Asia/Seoul')::date
      and cancelled_at is null and posted_at is null and (failed_at is null or failed_at < now() - interval '5 minutes')
    order by scheduled_on, entered_at, id for update skip locked
  loop
    begin
      posted := clock_timestamp();
      label := case when cardinality(r.rule_numbers) = 1 then r.descriptions[1]
        else '컴퓨터 규정 ' || array_to_string(r.rule_numbers, ', ') || '번' end;
      insert into public.point_records
        (computer_penalty_id, core_student_id, type, item, points, entered_by_name, created_by, recorded_at, created_at, source_type, source_key)
      values (r.id, r.core_student_id, 'NEGATIVE', left(label, 80), r.total, '컴감', r.actor,
        (posted at time zone 'Asia/Seoul')::date, posted, 'SYSTEM', 'computer-penalty:' || r.id);
      update private.computer_penalty_requests set posted_at = posted, failed_at = null, failure_code = null where id = r.id;
    exception when others then
      update private.computer_penalty_requests set failed_at = clock_timestamp(), failure_code = sqlstate where id = r.id;
    end;
  end loop;
end $$;

revoke all on function private.is_computer_supervisor(), private.post_computer_penalties(),
  private.reschedule_computer_penalties() from public, anon, authenticated;
revoke all on function public.computer_penalty_rules(), public.computer_penalty_students(),
  public.submit_computer_penalty(uuid, uuid, integer[]), public.computer_penalty_history(boolean),
  public.cancel_computer_penalty(uuid) from public, anon;
grant execute on function public.computer_penalty_rules(), public.computer_penalty_students(),
  public.submit_computer_penalty(uuid, uuid, integer[]), public.computer_penalty_history(boolean),
  public.cancel_computer_penalty(uuid) to authenticated;
select cron.schedule('computer-penalty-posting', '* * * * *', 'select private.post_computer_penalties()');
