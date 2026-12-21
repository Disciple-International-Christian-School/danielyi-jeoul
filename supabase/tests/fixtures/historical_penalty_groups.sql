-- Disposable audit fixture. Separate original timestamps simulate distinct
-- transactions even when loaded in one CI transaction.
create table discipline.audit_logs (
  id bigint generated always as identity primary key,
  actor_user_id uuid, action text, entity_type text, entity_id text,
  after_data jsonb, created_at timestamptz
);
do $$
declare
  actor uuid := '00000000-0000-4000-8000-000000000001';
  pupil uuid;
  point_id int;
  moment timestamptz;
  round int;
begin
  perform set_config('request.jwt.claim.sub',actor::text,true);
  perform set_config('test.role','lead',true);
  perform set_config('test.scope','HIGH',true);
  for round in 1..3 loop
    moment := timestamptz '2026-12-18 01:00+00' + round*interval '1 hour';
    for pupil in select core_student_id from public.students loop
      point_id := public.create_point_record_once(pupil,'NEGATIVE','Historical example',2,date '2026-12-21',gen_random_uuid());
      insert into discipline.audit_logs(actor_user_id,action,entity_type,entity_id,after_data,created_at)
      select actor,'INSERT','point_records',p.id::text,
        to_jsonb(p) || jsonb_build_object('created_at',moment,'request_id',
          case when round=3 then null else p.request_id end),moment
      from public.point_records p where p.id=point_id;
      if round=1 and pupil=(select min(core_student_id::text)::uuid from public.students) then
        update public.point_records set deleted_at=now() where id=point_id;
      end if;
    end loop;
  end loop;
end $$;
