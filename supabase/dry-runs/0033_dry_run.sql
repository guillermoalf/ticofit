-- PRUEBA de la migración 0033 (planilla ligada al rol). NO guarda nada.
-- Migración probada: sha256 7c4c589182de3e67cf40c48254e838393e2c87995b179f4dbbb4055d4b0a1a71
--
-- Pegá TODO en el SQL Editor de Supabase y dale Run. Siempre termina en "error" para deshacer todo:
--   DRYRUN_OK ... = pasó todo · DRYRUN_FALLAS ... = encontró problemas · otro = se cayó antes
-- Copiá solo la primera línea del mensaje.

do $dry$
declare resultado text;
begin
  begin
execute $mig$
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

$mig$;
execute $mig$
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

$mig$;
execute $tests$

do $t$
declare f text[] := '{}'; a uuid; c uuid;
begin
  if not exists (select 1 from public.staff_role_permissions where role_id = 'admin' and permission_id = 'payroll.manage') then f := f || 'admin lacks payroll.manage'::text; end if;
  if exists (select 1 from public.staff_role_permissions where role_id = 'coach' and permission_id = 'payroll.manage') then f := f || 'coach has payroll.manage'::text; end if;
  if exists (select 1 from public.staff s where s.can_manage_payroll is distinct from (s.role_id in ('owner','admin'))) then f := f || 'existing flags out of sync'::text; end if;
  insert into public.staff (full_name, role_id, can_manage_payroll) values ('DEMO Coach', 'coach', true) returning id into c;
  if (select can_manage_payroll from public.staff where id = c) then f := f || 'coach got payroll by hand'::text; end if;
  insert into public.staff (full_name, role_id, can_manage_payroll) values ('DEMO Admin', 'admin', false) returning id into a;
  if not (select can_manage_payroll from public.staff where id = a) then f := f || 'admin without payroll'::text; end if;
  update public.staff set role_id = 'admin' where id = c;
  if not (select can_manage_payroll from public.staff where id = c) then f := f || 'promoted coach without payroll'::text; end if;
  update public.staff set role_id = 'coach' where id = a;
  if (select can_manage_payroll from public.staff where id = a) then f := f || 'demoted admin kept payroll'::text; end if;
  update public.staff set can_manage_payroll = true where id = a;
  if (select can_manage_payroll from public.staff where id = a) then f := f || 'flag set by hand'::text; end if;
  f := array_remove(f, null);
  if cardinality(f) = 0 then raise exception 'DRYRUN_OK: todas las pruebas de la 0033 pasaron'; end if;
  raise exception 'DRYRUN_FALLAS (%): %', cardinality(f), array_to_string(f, ' | ');
end $t$;

$tests$;
  exception when others then resultado := sqlerrm;
  end;
  raise exception '%', coalesce(resultado, 'DRYRUN_ABORT: sin resultado');
end
$dry$;
