-- PRUEBA de la migración 0035 (roles: Administrador, Dueño, Encargado, Coach). NO guarda nada.
-- Migración probada: sha256 df898734276e4fc8f809ec2ef8d9f5e28f512c790664d285d19e65322a2e0a7f
--
-- Pegá TODO en el SQL Editor de Supabase y dale Run. Siempre termina en "error" para deshacer todo:
--   DRYRUN_OK ... = pasó todo · DRYRUN_FALLAS ... = encontró problemas · otro = se cayó antes
-- Copiá solo la primera línea del mensaje.

do $dry$
declare resultado text;
begin
  begin
execute $mig$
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

$mig$;
execute $mig$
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

$mig$;
execute $tests$
create function public.dryrun_check(p_name text, p_sql text, p_expected text) returns text
language plpgsql as $c$
declare n integer; got text;
begin
  begin
    execute p_sql;
    get diagnostics n = row_count;
    raise exception 'ok:%', n;
  exception when others then got := sqlerrm;
  end;
  if got like p_expected then return null; end if;
  return p_name || ' => ' || got;
end $c$;
grant execute on function public.dryrun_check(text, text, text) to anon, authenticated;
create function public.dryrun_value(p_sql text) returns text language plpgsql as $v$
declare r text; begin execute p_sql into r; return r; end $v$;
grant execute on function public.dryrun_value(text) to anon, authenticated;


do $t$
declare
  desk_id uuid; desk text; g uuid := '423357a5-633c-40f9-86a5-47c433075e11'; o uuid; e uuid; c uuid; x uuid;
  hg text := '{"x-staff-token":"dry-g"}'; ho text := '{"x-staff-token":"dry-o"}'; he text := '{"x-staff-token":"dry-e"}';
  f text[] := '{}'; v text;
begin
  -- shape
  v := (select string_agg(id || ':' || rank || ':' || label, ',' order by rank desc) from public.staff_roles);
  if v <> 'superadmin:40:Administrador,owner:30:Dueño,admin:20:Encargado,coach:10:Coach' then f := f || ('roles ' || v)::text; end if;
  if (select count(*) from public.staff_role_permissions where role_id = 'superadmin') <> (select count(*) from public.staff_permissions) then f := f || 'superadmin lacks a permission'::text; end if;
  if exists (select 1 from public.staff_role_permissions where role_id = 'admin' and permission_id in ('payroll.manage','settings.manage','data.delete','salons.manage')) then f := f || 'encargado too strong'::text; end if;
  if exists (select 1 from public.staff_role_permissions where role_id = 'coach' and permission_id in ('payments.cash','payments.review','memberships.write')) then f := f || 'coach has payments'::text; end if;
  if (select role_id || can_manage_payroll::text from public.staff where id = g) <> 'superadmintrue' then f := f || 'guillermo not superadmin'::text; end if;
  if exists (select 1 from public.staff s where s.can_manage_payroll is distinct from (s.role_id in ('owner','superadmin'))) then f := f || 'payroll flags'::text; end if;

  select p.id into desk_id from public.profiles p join public.desk_sedes d on d.desk_id = p.id
  where p.role::text in ('admin','desk') and p.authorized group by p.id having count(*) = 2 limit 1;
  desk := json_build_object('sub', desk_id, 'role', 'authenticated')::text;
  insert into public.staff (full_name, role_id) values ('DEMO Dueño', 'owner') returning id into o;
  insert into public.staff (full_name, role_id) values ('DEMO Encargado', 'admin') returning id into e;
  insert into public.staff (full_name, role_id) values ('DEMO Coach', 'coach') returning id into c;
  insert into public.staff_sedes values (o,'bellavista'),(e,'bellavista'),(c,'bellavista');
  if (select can_manage_payroll from public.staff where id = e) then f := f || 'encargado has payroll'::text; end if;
  insert into public.staff_sessions (token_hash, staff_id, desk_id, expires_at) values
    (encode(extensions.digest('dry-g','sha256'),'hex'), g, desk_id, now() + interval '5 minutes'),
    (encode(extensions.digest('dry-o','sha256'),'hex'), o, desk_id, now() + interval '5 minutes'),
    (encode(extensions.digest('dry-e','sha256'),'hex'), e, desk_id, now() + interval '5 minutes');
  perform set_config('request.jwt.claims', desk, true);
  execute 'set local role authenticated';

  -- Encargado: coaches only
  perform set_config('request.headers', he, true);
  x := public.staff_create('DEMO Coach 2', 'coach', array['bellavista'], '1234');
  f := f || public.dryrun_check('encargado creates encargado', $q$select public.staff_create('DEMO E2', 'admin', array['bellavista'], '1234')$q$, '%ROLE_NOT_ALLOWED%');
  f := f || public.dryrun_check('encargado edits coach', format($q$update public.staff set full_name = 'DEMO Coach X' where id = %L$q$, c), 'ok:1');
  f := f || public.dryrun_check('encargado promotes coach', format($q$update public.staff set role_id = 'admin' where id = %L$q$, c), '%ROLE_NOT_ALLOWED%');
  f := f || public.dryrun_check('encargado edits dueño', format($q$update public.staff set full_name = 'X' where id = %L$q$, o), 'ok:0');
  f := f || public.dryrun_check('encargado resets dueño pin', format($q$select public.staff_set_pin(%L, '1111')$q$, o), '%NOT_ALLOWED%');
  f := f || public.dryrun_check('encargado deletes', format($q$select public.owner_delete('staff', %L)$q$, c), '%NOT_ALLOWED%');

  -- Dueño: Dueños and below, never the Administrador
  perform set_config('request.headers', ho, true);
  x := public.staff_create('DEMO Dueña', 'owner', array['bellavista'], '1234');
  f := f || public.dryrun_check('dueño creates admin', $q$select public.staff_create('DEMO A', 'superadmin', array['bellavista'], '1234')$q$, '%ROLE_NOT_ALLOWED%');
  f := f || public.dryrun_check('dueño edits administrador', format($q$update public.staff set full_name = 'X' where id = %L$q$, g), 'ok:0');
  f := f || public.dryrun_check('dueño deletes administrador', format($q$select public.owner_delete('staff', %L)$q$, g), '%ROLE_NOT_ALLOWED%');
  f := f || public.dryrun_check('dueño deletes coach', format($q$select public.owner_delete('staff', %L)$q$, c), 'ok:1');
  f := f || public.dryrun_check('dueño deactivates dueña', format($q$update public.staff set active = false where id = %L$q$, x), 'ok:1');

  -- Administrador: everyone; but never the last one
  perform set_config('request.headers', hg, true);
  f := f || public.dryrun_check('last admin demotes self', format($q$update public.staff set role_id = 'owner' where id = %L$q$, g), '%LAST_SUPERADMIN%');
  f := f || public.dryrun_check('admin edits dueño', format($q$update public.staff set full_name = 'DEMO Dueño Y' where id = %L$q$, o), 'ok:1');
  x := public.staff_create('DEMO Admin 2', 'superadmin', array['bellavista'], '1234');
  if (select can_manage_payroll from public.staff where id = x) is not true then f := f || 'new admin without payroll'::text; end if;

  execute 'reset role';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
  f := f || public.dryrun_check('anon', $q$select public.staff_rank_ok('coach')$q$, '%permission denied%');
  execute 'reset role';

  f := array_remove(f, null);
  if cardinality(f) = 0 then raise exception 'DRYRUN_OK: todas las pruebas de la 0035 pasaron'; end if;
  raise exception 'DRYRUN_FALLAS (%): %', cardinality(f), array_to_string(f, ' | ');
end $t$;

$tests$;
  exception when others then resultado := sqlerrm;
  end;
  raise exception '%', coalesce(resultado, 'DRYRUN_ABORT: sin resultado');
end
$dry$;
