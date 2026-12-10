-- Disposable database after the computer penalty migration and comroom update.
begin;
do $$
declare
  supervisor uuid := gen_random_uuid();
  rejected boolean := false;
begin
  insert into auth.users(id,email) values (supervisor, 'computer-monitor@scale.dics.kr');
  perform set_config('test.role','lead',true);
  begin
    perform public.register_computer_supervisor(supervisor);
  exception when raise_exception then
    if sqlerrm <> '컴감 전용 Auth 계정이 필요합니다.' then raise; end if;
    rejected := true;
  end;
  assert rejected, 'Provisioning requires the new login email';

  -- Simulate the Auth Admin API conversion. Ownership uses the same UUID.
  update auth.users set email='comroom@scale.dics.kr' where id=supervisor;
  perform public.register_computer_supervisor(supervisor);
  assert exists (select from public.computer_supervisors where user_id=supervisor and must_change_password);
  update public.computer_supervisors set must_change_password=false where user_id=supervisor;
  perform set_config('request.jwt.claim.sub',supervisor::text,true);
  assert private.is_computer_supervisor(), 'Existing profile continues to identify the same user';
  assert not exists (select from public.admins where user_id=supervisor), 'Computer login has its own role';
end $$;
rollback;
