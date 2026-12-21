-- Run inside the CI rollback transaction. No production credentials or data.
set local role authenticated;
do $$
declare
  roster uuid[] := (select array_agg(core_student_id order by core_student_id) from public.students);
  day date := private.kst_today();
  token uuid := gen_random_uuid();
  groups jsonb;
  first_id bigint;
  second_id bigint;
  member int;
begin
  assert not has_table_privilege(current_user,'discipline.penalty_groups','select');
  assert not has_function_privilege('anon','public.cancel_penalty_group(bigint)','execute');
  assert public.create_group_point_once(9,'Fixture',roster,'NEGATIVE','Example',2,day,token)=2;
  assert public.create_group_point_once(9,'Fixture',roster,'NEGATIVE','Example',2,day,token)=2;
  assert public.create_group_point_once(9,'Fixture',roster,'NEGATIVE','Example',2,day,gen_random_uuid())=2;
  assert public.create_group_point_once(9,'Fixture',roster,'POSITIVE','Example',2,day,gen_random_uuid())=2;
  assert public.create_group_point_once(9,'Fixture',roster,'NEGATIVE','Example',2,day+1,gen_random_uuid())=2;
  groups := public.my_penalty_groups(day);
  assert jsonb_array_length(groups)=2 and (groups->0->>'size')::int=2;
  assert groups->0->>'blocked' is null and jsonb_array_length(public.my_penalty_groups(day+1))=1;
  first_id := (groups->1->>'id')::bigint;
  second_id := (groups->0->>'id')::bigint;
  assert first_id<>second_id;
  perform set_config('test.role','other',true);
  assert public.my_penalty_groups(day)='[]'::jsonb;
  begin
    perform public.cancel_penalty_group(second_id);
    assert false, 'non-discipline role';
  exception when raise_exception then assert sqlerrm like '취소할 수%'; end;
  perform set_config('test.role','lead',true);
  perform set_config('test.scope','MIDDLE',true);
  assert public.my_penalty_groups(day)='[]'::jsonb;
  begin
    perform public.cancel_penalty_group(second_id);
    assert false, 'out of scope';
  exception when raise_exception then assert sqlerrm like '취소할 수%'; end;
  perform set_config('test.scope','HIGH',true);
  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
  assert public.my_penalty_groups(day)='[]'::jsonb;
  begin
    perform public.cancel_penalty_group(second_id);
    assert false, 'wrong author';
  exception when raise_exception then assert sqlerrm like '취소할 수%'; end;
  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
  assert public.cancel_penalty_group(second_id)=2;
  assert public.cancel_penalty_group(second_id)=0;
  assert (select count(*) from public.point_records where deleted_at is not null)=2;
  assert (select count(*) from public.point_records where deleted_at is null and type='NEGATIVE'
    and request_id=md5(token::text || ':' || core_student_id::text)::uuid)=2;
  assert public.my_penalty_groups(day)->0->>'blocked'='취소 완료';
  select min(id) into member from public.point_records where type='NEGATIVE' and deleted_at is null and recorded_at=day;
  begin
    update public.reflection_records set submitted=true where point_record_id=member;
    perform public.cancel_penalty_group(first_id);
    assert false, 'submitted reflection';
  exception when raise_exception then assert sqlerrm like '공지 마감%'; end;
  begin
    update public.point_records set points=3 where id=member;
    perform public.cancel_penalty_group(first_id);
    assert false, 'edited member';
  exception when raise_exception then assert sqlerrm like '기록이나%'; end;
  begin
    update public.point_records set deleted_at=now() where id=member;
    perform public.cancel_penalty_group(first_id);
    assert false, 'partially cancelled';
  exception when raise_exception then assert sqlerrm like '기록이나%'; end;
  assert (select count(*) from public.point_records where deleted_at is null)=6;
end $$;
reset role;

do $$
declare
  g discipline.penalty_groups%rowtype;
  batch bigint;
  r int;
begin
  select * into strict g from discipline.penalty_groups where occurred_on=private.kst_today() and cancelled_at is null;
  select id into r from public.reflection_records where point_record_id=g.point_ids[1];
  begin
    insert into discipline.seondo_closures values('WEEKLY',date_trunc('week',g.occurred_on::timestamp)::date,now(),now());
    perform public.cancel_penalty_group(g.id);
    assert false, 'settlement';
  exception when raise_exception then assert sqlerrm like '정산 완료%'; end;
  begin
    insert into discipline.seondo_merit_allocations values(r,(select min(id) from public.point_records where type='POSITIVE'),1);
    perform public.cancel_penalty_group(g.id);
    assert false, 'allocation';
  exception when raise_exception then assert sqlerrm like '공지 마감%'; end;
  insert into discipline.seondo_notice_batches(notice_day,cutoff_at,cutoff_by) values(g.occurred_on,now(),auth.uid()) returning id into batch;
  insert into discipline.seondo_notice_entries(batch_id,reflection_id,core_student_id,grade,student_name,item,occurred_on,pages,is_double)
    select batch,r,core_student_id,9,'Fixture',item,recorded_at,2,false from public.point_records where id=g.point_ids[1];
  begin
    perform public.cancel_penalty_group(g.id);
    assert false, 'frozen member';
  exception when raise_exception then assert sqlerrm like '공지 마감%'; end;
  assert not exists(select from public.point_records where id=any(g.point_ids) and deleted_at is not null);
end $$;

-- Retiring an otherwise unreferenced account must preserve its receipt.
do $$
declare
  retired uuid := gen_random_uuid();
  saved bigint;
begin
  insert into auth.users(id) values(retired);
  insert into discipline.penalty_groups(author,request_id,grade,occurred_on,item,points,point_ids)
    values(retired,gen_random_uuid(),9,private.kst_today(),'Fixture',2,array[1]) returning id into saved;
  delete from auth.users where id=retired;
  assert exists(select from discipline.penalty_groups where id=saved and author is null);
end $$;
