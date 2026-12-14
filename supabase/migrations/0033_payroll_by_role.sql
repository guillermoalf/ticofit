-- 0033: payroll access comes from the role, not from a per-person checkbox.
-- Run in the Supabase SQL editor after supabase/dry-runs/0033_dry_run.sql passes.
-- Idempotent. Depends on 0023, 0029 and 0030.
--
-- Guillermo (2026-12): only Dueño and Administrador see salaries and run payroll.
--   * The role Administrador gets the permission payroll.manage (Dueño has every
--     permission already).
--   * staff.can_manage_payroll stays (every payroll check reads it) but is no longer
--     chosen by hand: a trigger sets it from the role on every insert and role change,
--     so it is true exactly when the role holds payroll.manage.

insert into public.staff_role_permissions (role_id, permission_id)
values ('admin', 'payroll.manage')
on conflict do nothing;

create or replace function public.sync_payroll_flag()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.can_manage_payroll := exists (
    select 1 from public.staff_role_permissions
    where role_id = new.role_id and permission_id = 'payroll.manage'
  );
  return new;
end;
$$;

revoke all on function public.sync_payroll_flag() from public, anon, authenticated;

-- Named to fire after guard_owner_role (triggers run in name order).
drop trigger if exists sync_payroll_flag on public.staff;
create trigger sync_payroll_flag before insert or update of role_id, can_manage_payroll on public.staff
  for each row execute function public.sync_payroll_flag();

-- Existing people: only rows whose flag disagrees with their role (owners already hold it).
update public.staff s
set can_manage_payroll = exists (
  select 1 from public.staff_role_permissions rp
  where rp.role_id = s.role_id and rp.permission_id = 'payroll.manage'
)
where s.can_manage_payroll is distinct from exists (
  select 1 from public.staff_role_permissions rp
  where rp.role_id = s.role_id and rp.permission_id = 'payroll.manage'
);
