-- Disposable test adapter. Scope predicate matches production.
create or replace function private.current_admin_scope() returns public.discipline_scope language sql stable as $$
  select coalesce(nullif(current_setting('test.scope',true),'')::public.discipline_scope,'ALL')
$$;
create function private.seondo_can_access_reflection_point(p_point_record_id integer)
returns boolean language sql stable set search_path='' as $$
  select case when account.scope='ALL' then true
    else exists(select 1 from public.point_records p join public.students s on s.core_student_id=p.core_student_id
      where p.id=p_point_record_id and case account.scope
        when 'ELEMENTARY' then s.grade between 1 and 6
        when 'MIDDLE' then s.grade between 7 and 8
        when 'HIGH' then s.grade between 9 and 12 else false end)
    end from (select private.current_admin_scope() as scope) account
$$;
