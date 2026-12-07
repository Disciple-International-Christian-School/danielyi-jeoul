-- Disposable database only. Synthetic identities are rolled back.
begin;
do $$
declare
  supervisor uuid := gen_random_uuid();
  lead_id uuid := gen_random_uuid();
  pupil uuid := gen_random_uuid();
  elementary uuid := gen_random_uuid();
  kept uuid := gen_random_uuid();
  cancelled uuid := gen_random_uuid();
  maximum uuid := gen_random_uuid();
  invalid_rules integer[];
  all_rules integer[];
  initial_day date;
begin
  insert into auth.users(id,email) values (supervisor,'computer-monitor@scale.dics.kr'),(lead_id,'lead@example.invalid');
  -- The personal-account form and legacy profile RPCs ultimately write this table.
  begin
    insert into public.admins(user_id, is_active, role, login_id, display_name)
      values (lead_id, true, 'SEONDO', 'comroom', '컴감');
    assert false, 'A supervisor identity must not receive a personal admin role';
  exception when check_violation then null; end;
  insert into public.admins(user_id, is_active, role, login_id, display_name)
    values (lead_id, true, 'SEONDO', 'fixture-lead', 'Fixture lead');
  begin
    update public.admins set display_name='컴퓨터 감독' where user_id=lead_id;
    assert false, 'Renaming an active personal admin must also enforce the boundary';
  exception when check_violation then null; end;
  begin
    update public.admins set login_id='COMROOM' where user_id=lead_id;
    assert false, 'The reserved login is independent of display name';
  exception when check_violation then null; end;
  update public.admins set is_active=false, login_id='comroom' where user_id=lead_id;
  begin
    update public.admins set is_active=true where user_id=lead_id;
    assert false, 'A misissued personal profile must remain inactive';
  exception when check_violation then null; end;
  update public.admins set login_id='fixture-lead', is_active=true where user_id=lead_id;
  insert into core.students values (pupil), (elementary);
  insert into public.students values (1,pupil,9,'Synthetic Nine','G9'),(2,elementary,6,'Synthetic Six','G6');
  perform set_config('request.jwt.claim.sub',lead_id::text,true);
  perform set_config('test.role','teacher',true);
  begin perform public.register_computer_supervisor(supervisor); assert false; exception when insufficient_privilege then null; end;
  perform set_config('test.role','lead',true);
  begin
    insert into public.computer_supervisors(user_id) values (lead_id);
    assert false, 'A personal admin cannot also be the shared supervisor';
  exception when check_violation then null; end;
  perform public.register_computer_supervisor(supervisor);
  begin
    insert into public.admins(user_id, is_active, role, login_id, display_name)
      values (supervisor, true, 'SEONDO', 'fixture-alternate', 'Fixture alternate');
    assert false, 'A different name must not give a computer supervisor general permissions';
  exception when check_violation then null; end;
  begin perform public.register_computer_supervisor(supervisor); assert false; exception when unique_violation then null; end;
  begin perform public.submit_computer_penalty(kept,pupil,array[1]); assert false; exception when insufficient_privilege then null; end;
  perform set_config('test.role','',true);
  perform set_config('request.jwt.claim.sub',supervisor::text,true);
  assert not exists(select from public.computer_penalty_students());
  begin perform public.submit_computer_penalty(kept,pupil,array[1]); assert false; exception when insufficient_privilege then null; end;
  update public.computer_supervisors set must_change_password=false;
  execute 'set local role authenticated';
  assert not exists(select from public.admins where user_id=supervisor);
  begin
    perform public.create_point_record_once(pupil,'NEGATIVE','General penalty',5,current_date,gen_random_uuid());
    assert false, 'A supervisor must not submit a regular discipline penalty';
  exception when raise_exception then assert sqlerrm='선도부 권한이 필요합니다.'; end;
  begin
    perform public.create_group_point_once(9,'G9',array[pupil],'NEGATIVE','Group penalty',5,current_date,gen_random_uuid());
    assert false, 'A supervisor must not submit group discipline penalties';
  exception when raise_exception then assert sqlerrm='선도부 권한이 필요합니다.'; end;
  assert (select count(*)=1 from public.computer_supervisors);
  update public.computer_supervisors set is_active=false;
  assert not found;
  assert (select count(*)=1 and min(grade)=9 from public.computer_penalty_students());
  assert (select count(*)=21 and sum(points)=126 from public.computer_penalty_rules());

  assert (select title='컴퓨터실 내에서 소란을 피운 경우' from public.computer_penalty_rules() where number=8);
  begin perform public.submit_computer_penalty(kept,elementary,array[1]); assert false; exception when raise_exception then null; end;
  for invalid_rules in select * from (values (array[1,1]),(array[21]),(array[]::integer[]),(array[1,null])) x(rules)
  loop
    begin perform public.submit_computer_penalty(kept,pupil,invalid_rules); assert false; exception when raise_exception then null; end;
  end loop;
  perform public.submit_computer_penalty(kept,pupil,array[25,8]);
  perform public.submit_computer_penalty(kept,pupil,array[8,25]);
  begin perform public.submit_computer_penalty(kept,pupil,array[2]); assert false; exception when raise_exception then null; end;
  perform public.submit_computer_penalty(cancelled,pupil,array[2]);
  perform public.cancel_computer_penalty(cancelled);
  select array_agg(number) into all_rules from public.computer_penalty_rules();
  perform public.submit_computer_penalty(maximum,pupil,all_rules);
  select scheduled_on into strict initial_day from public.computer_penalty_history() where id=kept;
  assert initial_day=private.seondo_following_school_day(private.kst_today(),1);
  assert exists(select from public.computer_penalty_history() where id=kept and total=13 and rule_numbers=array[8,25]);
  assert (select count(*)=2 from public.computer_penalty_history());
  assert (select count(*)=3 from public.computer_penalty_history(false));
  execute 'reset role';
  perform private.post_computer_penalties();
  assert (select requires_prior_warning from private.computer_penalty_rules where number=8);
  assert not exists(select from public.point_records);
  insert into discipline.seondo_holidays values(initial_day,'Test closure');
  assert (select scheduled_on > initial_day from private.computer_penalty_requests where id=kept);
  assert (select scheduled_on = initial_day from private.computer_penalty_requests where id=cancelled);
  perform set_config('request.jwt.claim.sub',lead_id::text,true);
  begin perform public.computer_penalty_history(); assert false; exception when insufficient_privilege then null; end;
  perform set_config('test.role','lead',true);
  assert (select count(*)=2 from public.computer_penalty_history());
  begin perform public.cancel_computer_penalty(kept); assert false; exception when insufficient_privilege then null; end;
  update public.computer_supervisors set is_active=false;
  perform set_config('request.jwt.claim.sub',supervisor::text,true);
  perform set_config('test.role','',true);
  begin perform public.submit_computer_penalty(gen_random_uuid(),pupil,array[1]); assert false; exception when insufficient_privilege then null; end;
  -- Force a missed run and transient failure, then retry twice.
  update private.computer_penalty_requests set scheduled_on=private.kst_today()-1;
  alter table public.point_records add constraint test_fail_post check(false);
  perform private.post_computer_penalties();
  assert (select count(*)=2 from private.computer_penalty_requests where failed_at is not null);
  alter table public.point_records drop constraint test_fail_post;
  update private.computer_penalty_requests set failed_at=now()-interval '6 minutes' where failed_at is not null;
  perform private.post_computer_penalties();
  perform private.post_computer_penalties();
  assert (select count(*)=2 and sum(points)=139 from public.point_records);
  assert exists(select from public.point_records where computer_penalty_id=kept and points=13 and type='NEGATIVE'
    and entered_by_name='컴감' and created_by=supervisor and recorded_at=private.kst_today());
  assert exists(select from public.point_records where computer_penalty_id=maximum and points=126);
  assert exists(select from public.v_weekly_scores_core_shadow where core_student_id=pupil and net_penalty_points >= 8);
  -- Close a fixed school week with only the two posted computer penalties.
  update public.point_records set recorded_at=date '2026-12-07', created_at=timestamptz '2026-12-07 00:01+09';
  insert into discipline.seondo_policy(starts_at) values (timestamptz '2026-12-07 00:00+09');
  perform private.seondo_finalize(timestamptz '2026-12-14 00:00+09');
  assert exists(select from discipline.seondo_weekly_training where core_student_id=pupil and weekly_net=-139);
  assert not has_function_privilege('anon','public.submit_computer_penalty(uuid,uuid,integer[])','execute');
  assert not has_function_privilege('authenticated','private.post_computer_penalties()','execute');
  assert not has_table_privilege('authenticated','public.computer_supervisors','insert');
  assert not has_column_privilege('authenticated','public.computer_supervisors','must_change_password','update');
  assert not has_table_privilege('authenticated','private.computer_penalty_requests','update');
end $$;
rollback;
