set local lock_timeout = '300ms';

-- Resolve the existing full-read cases once per statement rather than once
-- per reflection. Scoped SEONDO accounts still use the same student check.
alter policy reflection_records_read on public.reflection_records
using (
  case (select private.current_admin_role())
    when 'SASAENG' then true
    when 'SEONDO' then
      case when (select private.current_admin_scope()) = 'ALL' then true
        else private.seondo_can_access_reflection_point(point_record_id)
      end
    else false
  end
);
