-- Additional existing application contracts used by the training review workflow.
alter table public.admins add column discipline_scope public.discipline_scope, add column is_lead boolean default false;
create or replace function private.current_admin_role() returns text language sql stable security definer set search_path = '' as $$
  select role from public.admins where user_id = auth.uid() and is_active
$$;
create or replace function private.current_admin_is_lead() returns boolean language sql stable security definer set search_path = '' as $$
  select is_lead from public.admins where user_id = auth.uid() and is_active
$$;
create function private.current_admin_scope() returns public.discipline_scope language sql stable security definer set search_path = '' as $$
  select discipline_scope from public.admins where user_id = auth.uid() and is_active
$$;
create table discipline.audit_logs (
  actor_user_id uuid references auth.users(id), action text not null, entity_type text not null, entity_id text,
  before_data jsonb, after_data jsonb, created_at timestamptz not null default now()
);
