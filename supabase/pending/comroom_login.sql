-- Pending rollout. Reconcile the live migration ledger before applying.
-- For an existing supervisor, first change its Auth email through the Admin API
-- to comroom@scale.dics.kr using the UUID in public.computer_supervisors.
-- An email already owned by another Auth user must be resolved before rollout.
-- Preserve that UUID so profile ownership and penalty history continue to match.
do $$ begin
  if exists (
    select 1 from public.computer_supervisors s
    join auth.users u on u.id = s.user_id
    where u.email is distinct from 'comroom@scale.dics.kr'
  ) then
    raise exception '기존 컴감 Auth 계정의 이메일을 comroom@scale.dics.kr로 변경한 뒤 적용해 주세요.';
  end if;
end $$;

create or replace function public.register_computer_supervisor(p_user_id uuid) returns integer
language plpgsql security definer set search_path = '' as $$
begin
  if private.current_admin_is_lead() is not true then raise exception '선도부장 권한이 필요합니다.' using errcode='42501'; end if;
  if not exists (select from auth.users where id = p_user_id and email = 'comroom@scale.dics.kr') then
    raise exception '컴감 전용 Auth 계정이 필요합니다.';
  end if;
  insert into public.computer_supervisors (user_id) values (p_user_id);
  return 1;
end $$;
revoke all on function public.register_computer_supervisor(uuid) from public, anon;
grant execute on function public.register_computer_supervisor(uuid) to authenticated;

