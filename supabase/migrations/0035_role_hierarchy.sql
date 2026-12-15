-- 0035: four roles in a hierarchy — Administrador, Dueño, Encargado, Coach.
-- Run in the Supabase SQL editor after supabase/dry-runs/0035_dry_run.sql passes.
-- Idempotent. Depends on 0023, 0030 and 0033.
--
-- Guillermo (2026-12):
--   * Administrador (id superadmin, rank 40): Guillermo only. Every permission.
--   * Dueño (id owner, rank 30): Jeremy and his wife. Every permission (same as today).
--   * Encargado (id admin, rank 20): the senior employee who runs the day without
--     calling Jeremy: clients, receipts, cash, memberships, schedule, bookings, clock
--     corrections, coaches. No payroll, no settings, no deleting, no salones.
--     (The id stays 'admin' so nothing that references it breaks; only the label changes.)
--   * Coach (id coach, rank 10): clients, clinical history, measurements, routines,
--     bookings. No payments, no memberships.
--
-- Who manages whom (create, edit, change role, deactivate, reset PIN, delete):
--   Administrador and Dueño: anyone at their rank or below (a Dueño can add another Dueño,
--   never an Administrador). Encargado: only ranks below (coaches).
--   There is always at least one active Administrador and one active Dueño.

-- 1. Ranks and roles -------------------------------------------------------------------------------
alter table public.staff_roles add column if not exists rank integer not null default 0;

insert into public.staff_roles (id, label, sort_order, rank) values ('superadmin', 'Administrador', -1, 40)
on conflict (id) do update set label = excluded.label, sort_order = excluded.sort_order, rank = excluded.rank;
update public.staff_roles set rank = 30, label = 'Dueño' where id = 'owner';
update public.staff_roles set rank = 20, label = 'Encargado' where id = 'admin';
update public.staff_roles set rank = 10 where id = 'coach';

insert into public.staff_role_permissions (role_id, permission_id)
select 'superadmin', id from public.staff_permissions
on conflict do nothing;

delete from public.staff_role_permissions
where role_id = 'admin' and permission_id in ('payroll.manage', 'settings.manage', 'data.delete', 'salons.manage');
delete from public.staff_role_permissions
where role_id = 'coach' and permission_id in ('payments.cash', 'payments.review', 'memberships.write');

-- 2. Who may manage a role ----------------------------------------------------------------------------
-- The acting employee's rank (0 with no PIN session).
create or replace function public.staff_actor_rank()
returns integer
language sql
security definer
set search_path = public
stable
as $$
  select coalesce((
    select r.rank from public.staff st join public.staff_roles r on r.id = st.role_id
    where st.id = public.current_staff_id()), 0);
$$;

-- May the acting employee give, change or remove this role? With no PIN session
-- (SQL editor, service role) there is nobody to check: callers that need a session
-- (RLS, staff_create, owner_delete) require one on their own.
create or replace function public.staff_rank_ok(p_role_id text)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select case
    when public.current_staff_id() is null then true
    when public.staff_actor_rank() >= 30
      then public.staff_actor_rank() >= coalesce((select rank from public.staff_roles where id = p_role_id), 1000)
    else public.staff_actor_rank() > coalesce((select rank from public.staff_roles where id = p_role_id), 1000)
  end;
$$;

-- Kept for older callers: "owner" now means Dueño or Administrador.
create or replace function public.staff_is_owner()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select public.staff_actor_rank() >= 30;
$$;

-- 3. Guards on staff --------------------------------------------------------------------------------
create or replace function public.guard_owner_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.staff_rank_ok(new.role_id) or (tg_op = 'UPDATE' and not public.staff_rank_ok(old.role_id)) then
    raise exception 'ROLE_NOT_ALLOWED' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and old.active and old.role_id in ('owner', 'superadmin')
     and (new.role_id <> old.role_id or not new.active)
     and not exists (select 1 from public.staff where role_id = old.role_id and active and id <> old.id) then
    raise exception '%', case old.role_id when 'owner' then 'LAST_OWNER' else 'LAST_SUPERADMIN' end using errcode = '22023';
  end if;
  return new;
end;
$$;

create or replace function public.guard_staff_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.staff_rank_ok(old.role_id) then
    raise exception 'ROLE_NOT_ALLOWED' using errcode = '42501';
  end if;
  if old.active and old.role_id in ('owner', 'superadmin')
     and not exists (select 1 from public.staff where role_id = old.role_id and active and id <> old.id) then
    raise exception '%', case old.role_id when 'owner' then 'LAST_OWNER' else 'LAST_SUPERADMIN' end using errcode = '22023';
  end if;
  return old;
end;
$$;

revoke all on function public.guard_staff_delete() from public, anon, authenticated;
drop trigger if exists guard_staff_delete on public.staff;
create trigger guard_staff_delete before delete on public.staff
  for each row execute function public.guard_staff_delete();

-- Editing a person's record, PIN or sedes: their role must be one the actor may manage.
create or replace function public.staff_manageable(p_staff_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select public.staff_can('employees.manage') and exists (
    select 1 from public.staff t
    join public.staff_sedes ss on ss.staff_id = t.id
    where t.id = p_staff_id
      and ss.sede_id in (select public.staff_sede_ids())
      and public.staff_rank_ok(t.role_id)
  );
$$;

revoke all on function public.staff_actor_rank() from public, anon;
revoke all on function public.staff_rank_ok(text) from public, anon;
grant execute on function public.staff_actor_rank() to authenticated;
grant execute on function public.staff_rank_ok(text) to authenticated;

-- 4. People ---------------------------------------------------------------------------------------------
-- Guillermo becomes the Administrador (shown as such by the role, not a title).
update public.staff set role_id = 'superadmin', display_title = null
where id = '423357a5-633c-40f9-86a5-47c433075e11' and role_id <> 'superadmin';

-- Payroll follows the role (0033): resync anyone whose role lost or gained it.
update public.staff s
set can_manage_payroll = exists (
  select 1 from public.staff_role_permissions rp where rp.role_id = s.role_id and rp.permission_id = 'payroll.manage')
where s.can_manage_payroll is distinct from exists (
  select 1 from public.staff_role_permissions rp where rp.role_id = s.role_id and rp.permission_id = 'payroll.manage');
