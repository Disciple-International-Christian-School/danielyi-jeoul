-- Extend the disposable teacher fixture with the production-facing roster projection and ledger constraints.
alter table auth.users add column email text unique;
alter table public.admins add column login_id text not null, add column display_name text not null;
create view public.v_core_current_students as
  select core_student_id as student_id, name, grade, homeroom from public.students;
alter table public.point_records
  add column created_by uuid references auth.users(id),
  add constraint point_records_points_check check (points between 1 and 100),
  add constraint point_records_item_check check (char_length(item) between 1 and 80);
