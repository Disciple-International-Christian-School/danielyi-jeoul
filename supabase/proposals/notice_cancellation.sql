-- Reconcile eligible same-day cancellations. No historical data backfill.
-- Only the original regular batch can be adjusted. Capture every changed value
-- before replacing effective pages/allocations. No student names or auth payloads.
create table discipline.seondo_cancellation_history (
  revision bigint generated always as identity primary key,
  batch_id bigint not null references discipline.seondo_notice_batches(id),
  reflection_id integer not null references public.reflection_records(id),
  actor uuid,
  source text not null default 'AUTO' check (source in ('AUTO','APPROVED_REPAIR')),
  corrected_at timestamptz not null default clock_timestamp(),
  cancelled boolean not null,
  old_pages integer not null,
  new_pages integer not null,
  old_allocations jsonb not null,
  new_allocations jsonb not null,
  check (source <> 'AUTO' or actor is not null)
);
alter table discipline.seondo_cancellation_history enable row level security;
revoke all on discipline.seondo_cancellation_history from public, anon, authenticated, service_role;
create index seondo_cancellation_batch_idx on discipline.seondo_cancellation_history(batch_id);
create index seondo_cancellation_reflection_idx on discipline.seondo_cancellation_history(reflection_id);
create unique index seondo_cancellation_once on discipline.seondo_cancellation_history(reflection_id)
  where cancelled;

-- Owner-only, read-only replay. Include submitted rows in the comparison so a
-- review can detect their impact. A preview never changes a submission or a balance.
create function private.seondo_cancellation_plan(p_batch bigint, p_student uuid)
returns table (
  rid integer, cancelled boolean, submitted boolean, old_pages integer, new_pages integer,
  old_allocations jsonb, new_allocations jsonb
)
language plpgsql stable security invoker set search_path = '' as $$
declare
  cutoff timestamptz;
  starts timestamptz;
  penalty record;
  credit record;
  original_used jsonb := '{}';
  replay_used jsonb := '{}';
  original_allocations jsonb;
  remaining integer;
  take integer;
begin
  select b.cutoff_at, policy.starts_at into strict cutoff, starts
    from discipline.seondo_notice_batches b cross join discipline.seondo_policy policy
    where b.id=p_batch and policy.singleton;
  if exists (select from discipline.seondo_notice_batches where cutoff_at>cutoff) then
    raise exception 'Later cutoff exists. Review later allocations and carryovers first.';
  end if;

  for penalty in
    select e.reflection_id, e.pages, e.occurred_on, p.recorded_at, p.points,
      p.deleted_at, p.superseded_by_import_id, r.submitted, p.core_student_id,
      p.type, p.item, e.item as frozen_item,
      greatest(p.created_at,p.recorded_at::timestamp at time zone 'Asia/Seoul') as effective_at
    from discipline.seondo_notice_entries e
    join public.reflection_records r on r.id=e.reflection_id
    join public.point_records p on p.id=r.point_record_id
    where e.batch_id=p_batch and e.core_student_id=p_student
      and not e.is_double and e.source_batch_id is null
      -- A cancelled row without spending has no credits to release.
      and (p.deleted_at is null or exists (select from discipline.seondo_merit_allocations a
                                        where a.reflection_id=e.reflection_id))
      and not exists (select from discipline.seondo_cancellation_history h
                      where h.reflection_id=e.reflection_id and h.cancelled)
    order by p.points,p.created_at,p.id
  loop
    if penalty.core_student_id is distinct from p_student or penalty.superseded_by_import_id is not null
      or penalty.type <> 'NEGATIVE' or penalty.item is distinct from penalty.frozen_item
      or penalty.recorded_at<>penalty.occurred_on or penalty.effective_at<starts or penalty.effective_at>=cutoff then
      raise exception 'Frozen source changed. Manual review required.';
    end if;
    rid := penalty.reflection_id;
    submitted := penalty.submitted;
    cancelled := penalty.deleted_at is not null;
    old_pages := penalty.pages;
    select coalesce(jsonb_object_agg(a.merit_id::text,a.points),'{}'::jsonb)
      into old_allocations from discipline.seondo_merit_allocations a where a.reflection_id=rid;
    original_allocations := '{}';
    new_allocations := '{}';
    remaining := penalty.points;
    new_pages := case when cancelled then 0 else penalty.points end;

    -- Reserve usage from every other batch. Apply the original cutoff, not now().
    for credit in
      select m.id, m.points - coalesce((
        select sum(a.points)::integer from discipline.seondo_merit_allocations a
        where a.merit_id=m.id and not exists (
          select from discipline.seondo_notice_entries e
          where e.batch_id=p_batch and e.core_student_id=p_student and e.reflection_id=a.reflection_id
            and not e.is_double and e.source_batch_id is null)
      ),0) as available
      from public.point_records m
      cross join lateral (select greatest(m.created_at,
        m.recorded_at::timestamp at time zone 'Asia/Seoul') as effective_at) t
      where m.core_student_id=p_student and m.type='POSITIVE'
        and m.deleted_at is null and m.superseded_by_import_id is null
        and t.effective_at>=starts and t.effective_at<cutoff
        and ((penalty.recorded_at>=date '2026-11-30' and m.recorded_at=penalty.recorded_at)
          or (t.effective_at<=penalty.effective_at and private.seondo_merit_valid(
            (t.effective_at at time zone 'Asia/Seoul')::date,
            (penalty.effective_at at time zone 'Asia/Seoul')::date)))
      order by t.effective_at,m.id
    loop
      exit when remaining=0 and new_pages=0;
      if credit.available<0 then raise exception 'Overallocated merit'; end if;
      take := least(remaining,credit.available-coalesce((original_used->>credit.id::text)::integer,0));
      if take>0 then
        original_used := original_used || jsonb_build_object(credit.id,
          coalesce((original_used->>credit.id::text)::integer,0)+take);
        original_allocations := original_allocations || jsonb_build_object(credit.id,take);
        remaining := remaining-take;
      end if;
      take := least(new_pages,credit.available-coalesce((replay_used->>credit.id::text)::integer,0));
      if take>0 then
        replay_used := replay_used || jsonb_build_object(credit.id,
          coalesce((replay_used->>credit.id::text)::integer,0)+take);
        new_allocations := new_allocations || jsonb_build_object(credit.id,take);
        new_pages := new_pages-take;
      end if;
    end loop;
    if remaining<>old_pages or original_allocations<>old_allocations or new_pages>old_pages then
      raise exception 'Cannot reproduce original allocations or pages. Manual review required.';
    end if;
    if cancelled or old_pages<>new_pages or old_allocations<>new_allocations then return next; end if;
  end loop;
end;
$$;
revoke all on function private.seondo_cancellation_plan(bigint,uuid) from public, anon, authenticated, service_role;

-- Take the cutoff/settlement lock before target row locks.
-- An AFTER ROW-only lock would reverse the ordering used by group cancellation.
create function private.lock_seondo_cancellation()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from discipline.seondo_policy where singleton for update;
  return null;
end;
$$;
revoke all on function private.lock_seondo_cancellation() from public, anon, authenticated, service_role;
create trigger point_records_lock_cancel before update of deleted_at on public.point_records
for each statement execute function private.lock_seondo_cancellation();

-- Use the existing RLS-checked write. A failure aborts the entire cancellation.
-- Only fresh same-day corrections to unsubmitted, non-overdue obligations are automatic.
create function private.on_seondo_penalty_cancel()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  batch bigint;
  day_key date;
  target integer;
  reconciled boolean := false;
  change record;
  actor_id uuid := auth.uid();
begin
  -- Serialize with notice creation and settlement, including a cutoff racing a cancellation.
  perform 1 from discipline.seondo_policy where singleton for update;
  select e.batch_id,b.notice_day,r.id into batch,day_key,target
  from public.reflection_records r
  join discipline.seondo_notice_entries e on e.reflection_id=r.id
  join discipline.seondo_notice_batches b on b.id=e.batch_id
  where r.point_record_id=old.id and not e.is_double and e.source_batch_id is null;
  if not found or not exists (select from discipline.seondo_merit_allocations
                               where reflection_id=target) then return new; end if;
  if day_key<>private.kst_today() or actor_id is null
    or private.current_admin_role()::text is distinct from 'SEONDO'
    or not coalesce(private.seondo_can_access_reflection_point(old.id),false)
    or new.item is distinct from old.item or new.created_at is distinct from old.created_at
    or new.superseded_by_import_id is distinct from old.superseded_by_import_id
    or new.points<>old.points or new.core_student_id is distinct from old.core_student_id
    or new.recorded_at<>old.recorded_at or new.type<>old.type
    or exists(select from discipline.seondo_closures c where
      (c.kind='WEEKLY' and c.period_start=date_trunc('week',old.recorded_at::timestamp)::date)
      or (c.kind='MONTHLY' and c.period_start=date_trunc('month',old.recorded_at::timestamp)::date)) then
    raise exception '마감 이력 또는 변경된 원본을 확인한 뒤 관리자 정정이 필요합니다.';
  end if;
  -- Serialize source edits before validating the replay.
  perform p.id from public.point_records p
    where p.core_student_id=old.core_student_id order by p.id for update;
  perform r.id from public.reflection_records r
    join discipline.seondo_notice_entries e on e.reflection_id=r.id
    where e.batch_id=batch and e.core_student_id=old.core_student_id
    order by r.id for update of r;
  for change in select * from private.seondo_cancellation_plan(batch,old.core_student_id) loop
    if change.cancelled and change.rid=target then reconciled:=true; end if;
    if change.cancelled and change.rid<>target then
      raise exception '이전 취소 건의 상점 사용 내역을 먼저 확인하세요.';
    end if;
    if change.submitted or exists(select from public.reflection_records r
      where r.id=change.rid and (r.due_at<=clock_timestamp() or r.deadline_changed_by is not null
        or r.deadline_change_reason is not null or r.submitted_at is not null)) then
      raise exception '제출 완료, 기한 변경 또는 기한이 지난 반성문에 영향을 줍니다. 관리자 정정이 필요합니다.';
    end if;
    if exists(select from public.reflection_records r
      join public.point_records p on p.id=r.point_record_id
      join discipline.seondo_closures c on
        (c.kind='WEEKLY' and c.period_start=date_trunc('week',p.recorded_at::timestamp)::date)
        or (c.kind='MONTHLY' and c.period_start=date_trunc('month',p.recorded_at::timestamp)::date)
      where r.id=change.rid) then
      raise exception '정산 완료 이력에 영향을 줍니다. 관리자 정정이 필요합니다.';
    end if;
    insert into discipline.seondo_cancellation_history
      (batch_id,reflection_id,actor,cancelled,old_pages,new_pages,old_allocations,new_allocations)
    values (batch,change.rid,actor_id,change.cancelled,change.old_pages,change.new_pages,
      change.old_allocations,change.new_allocations);
    delete from discipline.seondo_merit_allocations where reflection_id=change.rid;
    insert into discipline.seondo_merit_allocations(reflection_id,merit_id,points)
      select change.rid,key::integer,value::integer from jsonb_each_text(change.new_allocations);
    update discipline.seondo_notice_entries set pages=change.new_pages
      where batch_id=batch and reflection_id=change.rid;
  end loop;
  if not reconciled then
    raise exception '원본 벌점과 출력 기준이 다릅니다. 관리자 정정이 필요합니다.';
  end if;
  return new;
end;
$$;
revoke all on function private.on_seondo_penalty_cancel() from public, anon, authenticated, service_role;
create trigger point_records_reconcile_cancel after update of deleted_at on public.point_records
for each row when (old.type='NEGATIVE' and old.deleted_at is null and new.deleted_at is not null)
execute function private.on_seondo_penalty_cancel();
