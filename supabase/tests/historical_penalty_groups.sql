-- Run after the synthetic audit and historical receipt migration.
do $$
declare
  g discipline.penalty_groups%rowtype;
  receipts jsonb;
begin
  assert (select count(*) from discipline.penalty_groups where legacy_audit_id is not null)=2;
  assert (select sum(cardinality(point_ids)) from discipline.penalty_groups where legacy_audit_id is not null)=4;
  assert not exists (select from discipline.penalty_groups g where legacy_audit_id is not null and request_id is not null);
  select * into strict g from discipline.penalty_groups
    where legacy_audit_id is not null and created_at=timestamptz '2026-12-18 02:00+00';
  execute 'set local role authenticated';
  receipts := public.my_penalty_groups(date '2026-12-21');
  assert exists(select from jsonb_array_elements(receipts) r where r->>'id'=g.id::text
    and (r->>'historical')::boolean and (r->>'size')::int=2
    and (r->>'active_count')::int=1 and (r->>'cancelled_count')::int=1 and r->>'blocked' is not null);
  assert exists(select from jsonb_array_elements(public.my_penalty_groups(null)) r where r->>'id'=g.id::text);
  begin
    perform public.cancel_penalty_group(g.id);
    assert false, 'historical receipt must be read only';
  exception when raise_exception then assert sqlerrm like '취소할 수%'; end;
  perform set_config('test.scope','MIDDLE',true);
  assert public.my_penalty_groups(date '2026-12-21')='[]'::jsonb;
  perform set_config('test.scope','HIGH',true);
  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
  assert public.my_penalty_groups(date '2026-12-21')='[]'::jsonb;
  execute 'reset role';
  assert (select count(*) from public.point_records where id=any(g.point_ids) and deleted_at is not null)=1;
end $$;
-- The upgrade must preserve real-time group capture and cancellation.
do $$
declare
  day date := private.kst_today()+2;
  roster uuid[] := (select array_agg(core_student_id order by core_student_id) from public.students);
  receipt jsonb;
  gid bigint;
begin
  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
  perform set_config('test.role','lead',true);
  perform set_config('test.scope','HIGH',true);
  execute 'set local role authenticated';
  assert public.create_group_point_once(9,'Fixture',roster,'NEGATIVE','Live after upgrade',2,day,gen_random_uuid())=2;
  select j into strict receipt from jsonb_array_elements(public.my_penalty_groups(day)) j
    where j->>'item'='Live after upgrade';
  assert receipt->>'historical'='false' and (receipt->>'active_count')::int=2 and receipt->>'blocked' is null;
  gid := (receipt->>'id')::bigint;
  assert public.cancel_penalty_group(gid)=2;
  assert public.cancel_penalty_group(gid)=0;
  select j into strict receipt from jsonb_array_elements(public.my_penalty_groups(day)) j where j->>'id'=gid::text;
  assert (receipt->>'active_count')::int=0 and (receipt->>'cancelled_count')::int=2;
  execute 'reset role';
end $$;
