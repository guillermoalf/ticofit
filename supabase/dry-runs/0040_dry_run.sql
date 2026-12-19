-- PRUEBA de la migración 0040 (cupo por disciplina, reserva 24 h antes, PIN para borrar). NO guarda nada.
-- Migración probada: sha256 50dbb65eddd08ba6bfe2412256cbc399c857a8f9595d6a72d6af69e917b6563e
--
-- Pegá TODO en el SQL Editor de Supabase y dale Run. Siempre termina en "error" para deshacer todo:
--   DRYRUN_OK ... = pasó todo · DRYRUN_FALLAS ... = encontró problemas · otro = se cayó antes
-- Copiá solo la primera línea del mensaje.
do $dry$
declare resultado text;
begin
  begin
execute $mig$
-- 0040: classes take their cupo from the discipline; booking opens 24 h before; PIN to delete.
--
--   * A salón is just a room: several disciplines share it with different cupos, so
--     the cupo lives on the discipline (now required) and on each class, which can
--     still change it. salones.capacity stays as an unused, nullable column.
--   * Clients book from exactly 24 hours before the class (setting
--     reservations.opens_hours_before), not N days ahead. Staff are not limited.
--   * structure_delete_pin(kind, id, pin): deleting a salón or a discipline asks the
--     acting person's PIN again, with the same attempt counter and lock.
--
-- Idempotent.

-- 1. Settings ---------------------------------------------------------------------------
insert into public.app_settings (key, value, label) values
  ('reservations.opens_hours_before', '24', 'Horas antes de la clase en que se abre la reserva')
on conflict (key) do nothing;

alter table public.app_settings drop constraint if exists app_settings_reservation_rules_check;
alter table public.app_settings add constraint app_settings_reservation_rules_check check (
  case
    when key not in ('reservations.cancel_cutoff_hours', 'reservations.book_ahead_days', 'reservations.opens_hours_before') then true
    when jsonb_typeof(value) <> 'number' then false
    when (value #>> '{}') !~ '^[0-9]{1,3}$' then false
    when key = 'reservations.cancel_cutoff_hours' then (value #>> '{}')::integer between 0 and 48
    when key = 'reservations.opens_hours_before' then (value #>> '{}')::integer between 1 and 168
    else (value #>> '{}')::integer between 1 and 30
  end
);

-- 2. Cupo on the discipline -----------------------------------------------------------
-- A discipline without one takes the largest salón it was linked to, else its sede's building.
update public.disciplines d set default_capacity = coalesce(
  (select max(s.capacity) from public.discipline_salons ds join public.salones s on s.id = ds.salon_id where ds.discipline_id = d.id),
  (select min(building_capacity) from public.sedes))
where d.default_capacity is null;
alter table public.disciplines alter column default_capacity set not null;
alter table public.salones alter column capacity drop not null;

-- 3. Classes: cupo = the class's own, else the discipline's --------------------------------
create or replace function public.classes_ensure(p_sede_id text, p_from date, p_to date)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_from date := greatest(p_from, public.today_cr());
  v_to   date := least(p_to, public.today_cr() + 60);
begin
  if p_sede_id is null or v_from > v_to then
    return;
  end if;
  insert into public.classes (sede_id, discipline_id, salon_id, coach_staff_id, template_id,
                              template_slot, starts_at, ends_at, capacity)
  select t.sede_id, t.discipline_id, t.salon_id, t.coach_staff_id, t.id,
         s.starts_at, s.starts_at, s.starts_at + make_interval(mins => t.duration_min),
         coalesce(t.capacity, d.default_capacity)
  from public.class_templates t
  join public.disciplines d on d.id = t.discipline_id
  cross join generate_series(v_from, v_to, interval '1 day') dd
  -- Hourly templates: one class every hour while it still ends by repeat_until.
  cross join lateral (
    select (dd::date + t.start_time + make_interval(hours => k)) at time zone 'America/Costa_Rica' as starts_at
    from generate_series(0, case when t.repeat_until is null then 0 else floor(
      extract(epoch from (t.repeat_until - t.start_time - make_interval(mins => t.duration_min))) / 3600)::integer end) k
  ) s
  where t.sede_id = p_sede_id
    and t.active
    and extract(isodow from dd)::smallint = any (t.weekdays)
    and dd::date between t.valid_from and coalesce(t.valid_until, 'infinity'::date)
    and s.starts_at > now()
  on conflict (template_id, template_slot) do nothing;
end;
$$;

create or replace function public.class_save(p_id uuid, p_class jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old    public.classes;
  v_sede   text;
  v_disc   uuid := (p_class ->> 'discipline_id')::uuid;
  v_salon  uuid := (p_class ->> 'salon_id')::uuid;
  v_coach  uuid := nullif(p_class ->> 'coach_staff_id', '')::uuid;
  v_start  timestamptz := (p_class ->> 'starts_at')::timestamptz;
  v_end    timestamptz := (p_class ->> 'ends_at')::timestamptz;
  v_cap    integer := nullif(p_class ->> 'capacity', '')::integer;
  v_booked integer := 0;
  v_id     uuid;
begin
  if p_id is not null then
    select * into v_old from public.classes where id = p_id for update;
    if v_old.id is null then raise exception 'NOT_ALLOWED'; end if;
    v_sede := v_old.sede_id;
  else
    v_sede := p_class ->> 'sede_id';
  end if;
  if not public.staff_can_sede('schedule.write', v_sede) then
    raise exception 'NOT_ALLOWED';
  end if;
  if not exists (select 1 from public.salones where id = v_salon and sede_id = v_sede and active) then
    raise exception 'SALON_NOT_IN_SEDE';
  end if;
  if not exists (select 1 from public.disciplines where id = v_disc and active) then
    raise exception 'DISCIPLINE_NOT_AVAILABLE';
  end if;
  if v_coach is not null and not exists (
    select 1 from public.staff s join public.staff_sedes ss on ss.staff_id = s.id
    where s.id = v_coach and s.active and ss.sede_id = v_sede) then
    raise exception 'COACH_NOT_IN_SEDE';
  end if;
  if v_start is null or v_end is null or v_start <= now() then
    raise exception 'CLASS_IN_THE_PAST';
  end if;
  v_cap := coalesce(v_cap, (select default_capacity from public.disciplines where id = v_disc));

  if p_id is null then
    insert into public.classes (sede_id, discipline_id, salon_id, coach_staff_id, starts_at, ends_at, capacity)
    values (v_sede, v_disc, v_salon, v_coach, v_start, v_end, v_cap)
    returning id into v_id;
  else
    if v_old.status = 'cancelled' then raise exception 'CLASS_CANCELLED'; end if;
    select count(*) into v_booked from public.class_reservations where class_id = p_id and status = 'booked';
    if v_booked > v_cap then raise exception 'CAPACITY_BELOW_BOOKED'; end if;
    -- It keeps its template_slot, so the template never regenerates the slot it
    -- was moved from.
    update public.classes set
      discipline_id = v_disc, salon_id = v_salon, coach_staff_id = v_coach,
      starts_at = v_start, ends_at = v_end, capacity = v_cap
    where id = p_id
    returning id into v_id;
  end if;
  return v_id;
end;
$$;

-- 4. Booking window --------------------------------------------------------------------
create or replace function public.reservation_book(p_class_id uuid, p_client_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_own    uuid := public.own_client_id();
  v_client uuid := coalesce(p_client_id, v_own);
  v_staff  uuid := public.current_staff_id();
  v_class  public.classes;
  v_sede   public.sedes;
  v_status text;
  v_booked integer;
  v_id     uuid;
  v_by_staff boolean;
begin
  select * into v_class from public.classes where id = p_class_id;
  if v_class.id is null or v_client is null then raise exception 'NOT_ALLOWED'; end if;

  v_by_staff := v_own is null or v_client <> v_own;
  if v_by_staff then
    if not public.staff_can_client('reservations.write', v_client)
       or not public.staff_can_sede('reservations.write', v_class.sede_id) then
      raise exception 'NOT_ALLOWED';
    end if;
  end if;

  -- Serialize every booking of this sede.
  select * into v_sede from public.sedes where id = v_class.sede_id for update;
  select * into v_class from public.classes where id = p_class_id for update;

  if (select sede_id from public.clients where id = v_client) <> v_class.sede_id then
    raise exception 'OTHER_SEDE';
  end if;
  if v_class.status <> 'scheduled' then raise exception 'CLASS_CANCELLED'; end if;
  if v_by_staff then
    if v_class.ends_at <= now() then raise exception 'CLASS_OVER'; end if;
  else
    if v_sede.status <> 'open' then raise exception 'SEDE_NOT_OPEN'; end if;
    if v_class.starts_at <= now() then raise exception 'CLASS_STARTED'; end if;
    -- Booking opens a fixed number of hours before the class (24: at 5pm on
    -- the 12th for the 5pm class of the 13th), never earlier.
    if now() < v_class.starts_at - make_interval(hours => public.setting_int('reservations.opens_hours_before', 24)) then
      raise exception 'TOO_EARLY';
    end if;
  end if;

  select status into v_status from public.membership_overview where client_id = v_client;
  if coalesce(v_status, 'none') not in ('active', 'overdue') then
    raise exception 'MEMBERSHIP_INACTIVE';
  end if;

  if exists (select 1 from public.class_reservations
             where class_id = p_class_id and client_id = v_client and status = 'booked') then
    raise exception 'ALREADY_BOOKED';
  end if;

  select count(*) into v_booked from public.class_reservations where class_id = p_class_id and status = 'booked';
  if v_booked >= v_class.capacity then raise exception 'CLASS_FULL'; end if;
  if public.sede_booked_between(v_class.sede_id, v_class.starts_at, v_class.ends_at) >= v_sede.building_capacity then
    raise exception 'BUILDING_FULL';
  end if;

  insert into public.class_reservations (class_id, client_id, booked_by_staff, updated_by_staff)
  values (p_class_id, v_client, case when v_by_staff then v_staff end, case when v_by_staff then v_staff end)
  returning id into v_id;
  return v_id;
end;
$$;

-- 5. Delete a salón or a discipline with the PIN -------------------------------------------
-- Returns 'OK', or 'WRONG_PIN' / 'PIN_LOCKED' / 'NO_PIN' without raising, so a wrong
-- attempt still counts.
create or replace function public.structure_delete_pin(p_kind text, p_id uuid, p_pin text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_staff uuid := public.current_staff_id();
  v_ok    text;
begin
  if v_staff is null or not public.staff_can('salons.manage') then
    raise exception 'NOT_ALLOWED' using errcode = '42501';
  end if;
  v_ok := public.staff_pin_ok(v_staff, p_pin);
  if v_ok <> 'OK' then return v_ok; end if;
  perform public.structure_delete(p_kind, p_id);
  return 'OK';
end;
$$;
revoke all on function public.structure_delete_pin(text, uuid, text) from public, anon;
grant execute on function public.structure_delete_pin(text, uuid, text) to authenticated;

$mig$;
execute $mig$
-- 0040: classes take their cupo from the discipline; booking opens 24 h before; PIN to delete.
--
--   * A salón is just a room: several disciplines share it with different cupos, so
--     the cupo lives on the discipline (now required) and on each class, which can
--     still change it. salones.capacity stays as an unused, nullable column.
--   * Clients book from exactly 24 hours before the class (setting
--     reservations.opens_hours_before), not N days ahead. Staff are not limited.
--   * structure_delete_pin(kind, id, pin): deleting a salón or a discipline asks the
--     acting person's PIN again, with the same attempt counter and lock.
--
-- Idempotent.

-- 1. Settings ---------------------------------------------------------------------------
insert into public.app_settings (key, value, label) values
  ('reservations.opens_hours_before', '24', 'Horas antes de la clase en que se abre la reserva')
on conflict (key) do nothing;

alter table public.app_settings drop constraint if exists app_settings_reservation_rules_check;
alter table public.app_settings add constraint app_settings_reservation_rules_check check (
  case
    when key not in ('reservations.cancel_cutoff_hours', 'reservations.book_ahead_days', 'reservations.opens_hours_before') then true
    when jsonb_typeof(value) <> 'number' then false
    when (value #>> '{}') !~ '^[0-9]{1,3}$' then false
    when key = 'reservations.cancel_cutoff_hours' then (value #>> '{}')::integer between 0 and 48
    when key = 'reservations.opens_hours_before' then (value #>> '{}')::integer between 1 and 168
    else (value #>> '{}')::integer between 1 and 30
  end
);

-- 2. Cupo on the discipline -----------------------------------------------------------
-- A discipline without one takes the largest salón it was linked to, else its sede's building.
update public.disciplines d set default_capacity = coalesce(
  (select max(s.capacity) from public.discipline_salons ds join public.salones s on s.id = ds.salon_id where ds.discipline_id = d.id),
  (select min(building_capacity) from public.sedes))
where d.default_capacity is null;
alter table public.disciplines alter column default_capacity set not null;
alter table public.salones alter column capacity drop not null;

-- 3. Classes: cupo = the class's own, else the discipline's --------------------------------
create or replace function public.classes_ensure(p_sede_id text, p_from date, p_to date)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_from date := greatest(p_from, public.today_cr());
  v_to   date := least(p_to, public.today_cr() + 60);
begin
  if p_sede_id is null or v_from > v_to then
    return;
  end if;
  insert into public.classes (sede_id, discipline_id, salon_id, coach_staff_id, template_id,
                              template_slot, starts_at, ends_at, capacity)
  select t.sede_id, t.discipline_id, t.salon_id, t.coach_staff_id, t.id,
         s.starts_at, s.starts_at, s.starts_at + make_interval(mins => t.duration_min),
         coalesce(t.capacity, d.default_capacity)
  from public.class_templates t
  join public.disciplines d on d.id = t.discipline_id
  cross join generate_series(v_from, v_to, interval '1 day') dd
  -- Hourly templates: one class every hour while it still ends by repeat_until.
  cross join lateral (
    select (dd::date + t.start_time + make_interval(hours => k)) at time zone 'America/Costa_Rica' as starts_at
    from generate_series(0, case when t.repeat_until is null then 0 else floor(
      extract(epoch from (t.repeat_until - t.start_time - make_interval(mins => t.duration_min))) / 3600)::integer end) k
  ) s
  where t.sede_id = p_sede_id
    and t.active
    and extract(isodow from dd)::smallint = any (t.weekdays)
    and dd::date between t.valid_from and coalesce(t.valid_until, 'infinity'::date)
    and s.starts_at > now()
  on conflict (template_id, template_slot) do nothing;
end;
$$;

create or replace function public.class_save(p_id uuid, p_class jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old    public.classes;
  v_sede   text;
  v_disc   uuid := (p_class ->> 'discipline_id')::uuid;
  v_salon  uuid := (p_class ->> 'salon_id')::uuid;
  v_coach  uuid := nullif(p_class ->> 'coach_staff_id', '')::uuid;
  v_start  timestamptz := (p_class ->> 'starts_at')::timestamptz;
  v_end    timestamptz := (p_class ->> 'ends_at')::timestamptz;
  v_cap    integer := nullif(p_class ->> 'capacity', '')::integer;
  v_booked integer := 0;
  v_id     uuid;
begin
  if p_id is not null then
    select * into v_old from public.classes where id = p_id for update;
    if v_old.id is null then raise exception 'NOT_ALLOWED'; end if;
    v_sede := v_old.sede_id;
  else
    v_sede := p_class ->> 'sede_id';
  end if;
  if not public.staff_can_sede('schedule.write', v_sede) then
    raise exception 'NOT_ALLOWED';
  end if;
  if not exists (select 1 from public.salones where id = v_salon and sede_id = v_sede and active) then
    raise exception 'SALON_NOT_IN_SEDE';
  end if;
  if not exists (select 1 from public.disciplines where id = v_disc and active) then
    raise exception 'DISCIPLINE_NOT_AVAILABLE';
  end if;
  if v_coach is not null and not exists (
    select 1 from public.staff s join public.staff_sedes ss on ss.staff_id = s.id
    where s.id = v_coach and s.active and ss.sede_id = v_sede) then
    raise exception 'COACH_NOT_IN_SEDE';
  end if;
  if v_start is null or v_end is null or v_start <= now() then
    raise exception 'CLASS_IN_THE_PAST';
  end if;
  v_cap := coalesce(v_cap, (select default_capacity from public.disciplines where id = v_disc));

  if p_id is null then
    insert into public.classes (sede_id, discipline_id, salon_id, coach_staff_id, starts_at, ends_at, capacity)
    values (v_sede, v_disc, v_salon, v_coach, v_start, v_end, v_cap)
    returning id into v_id;
  else
    if v_old.status = 'cancelled' then raise exception 'CLASS_CANCELLED'; end if;
    select count(*) into v_booked from public.class_reservations where class_id = p_id and status = 'booked';
    if v_booked > v_cap then raise exception 'CAPACITY_BELOW_BOOKED'; end if;
    -- It keeps its template_slot, so the template never regenerates the slot it
    -- was moved from.
    update public.classes set
      discipline_id = v_disc, salon_id = v_salon, coach_staff_id = v_coach,
      starts_at = v_start, ends_at = v_end, capacity = v_cap
    where id = p_id
    returning id into v_id;
  end if;
  return v_id;
end;
$$;

-- 4. Booking window --------------------------------------------------------------------
create or replace function public.reservation_book(p_class_id uuid, p_client_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_own    uuid := public.own_client_id();
  v_client uuid := coalesce(p_client_id, v_own);
  v_staff  uuid := public.current_staff_id();
  v_class  public.classes;
  v_sede   public.sedes;
  v_status text;
  v_booked integer;
  v_id     uuid;
  v_by_staff boolean;
begin
  select * into v_class from public.classes where id = p_class_id;
  if v_class.id is null or v_client is null then raise exception 'NOT_ALLOWED'; end if;

  v_by_staff := v_own is null or v_client <> v_own;
  if v_by_staff then
    if not public.staff_can_client('reservations.write', v_client)
       or not public.staff_can_sede('reservations.write', v_class.sede_id) then
      raise exception 'NOT_ALLOWED';
    end if;
  end if;

  -- Serialize every booking of this sede.
  select * into v_sede from public.sedes where id = v_class.sede_id for update;
  select * into v_class from public.classes where id = p_class_id for update;

  if (select sede_id from public.clients where id = v_client) <> v_class.sede_id then
    raise exception 'OTHER_SEDE';
  end if;
  if v_class.status <> 'scheduled' then raise exception 'CLASS_CANCELLED'; end if;
  if v_by_staff then
    if v_class.ends_at <= now() then raise exception 'CLASS_OVER'; end if;
  else
    if v_sede.status <> 'open' then raise exception 'SEDE_NOT_OPEN'; end if;
    if v_class.starts_at <= now() then raise exception 'CLASS_STARTED'; end if;
    -- Booking opens a fixed number of hours before the class (24: at 5pm on
    -- the 12th for the 5pm class of the 13th), never earlier.
    if now() < v_class.starts_at - make_interval(hours => public.setting_int('reservations.opens_hours_before', 24)) then
      raise exception 'TOO_EARLY';
    end if;
  end if;

  select status into v_status from public.membership_overview where client_id = v_client;
  if coalesce(v_status, 'none') not in ('active', 'overdue') then
    raise exception 'MEMBERSHIP_INACTIVE';
  end if;

  if exists (select 1 from public.class_reservations
             where class_id = p_class_id and client_id = v_client and status = 'booked') then
    raise exception 'ALREADY_BOOKED';
  end if;

  select count(*) into v_booked from public.class_reservations where class_id = p_class_id and status = 'booked';
  if v_booked >= v_class.capacity then raise exception 'CLASS_FULL'; end if;
  if public.sede_booked_between(v_class.sede_id, v_class.starts_at, v_class.ends_at) >= v_sede.building_capacity then
    raise exception 'BUILDING_FULL';
  end if;

  insert into public.class_reservations (class_id, client_id, booked_by_staff, updated_by_staff)
  values (p_class_id, v_client, case when v_by_staff then v_staff end, case when v_by_staff then v_staff end)
  returning id into v_id;
  return v_id;
end;
$$;

-- 5. Delete a salón or a discipline with the PIN -------------------------------------------
-- Returns 'OK', or 'WRONG_PIN' / 'PIN_LOCKED' / 'NO_PIN' without raising, so a wrong
-- attempt still counts.
create or replace function public.structure_delete_pin(p_kind text, p_id uuid, p_pin text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_staff uuid := public.current_staff_id();
  v_ok    text;
begin
  if v_staff is null or not public.staff_can('salons.manage') then
    raise exception 'NOT_ALLOWED' using errcode = '42501';
  end if;
  v_ok := public.staff_pin_ok(v_staff, p_pin);
  if v_ok <> 'OK' then return v_ok; end if;
  perform public.structure_delete(p_kind, p_id);
  return 'OK';
end;
$$;
revoke all on function public.structure_delete_pin(text, uuid, text) from public, anon;
grant execute on function public.structure_delete_pin(text, uuid, text) to authenticated;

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
  desk_id uuid; desk text; u1 uuid := gen_random_uuid(); j1 text;
  o uuid; c uuid; k1 uuid; plan uuid; s_small uuid; s_del uuid; d uuid; tpl uuid;
  c20 uuid; c30 uuid; cls uuid; v text; d1 date := public.today_cr() + 1;
  ho text := '{"x-staff-token":"dry-o"}'; hc text := '{"x-staff-token":"dry-c"}';
  f text[] := '{}';
begin
  select p.id into desk_id from public.profiles p join public.desk_sedes ds on ds.desk_id = p.id
  where p.role::text in ('admin','desk') and p.authorized group by p.id having count(*) = 2 limit 1;
  desk := json_build_object('sub', desk_id, 'role', 'authenticated')::text;
  j1 := json_build_object('sub', u1, 'role', 'authenticated')::text;

  if exists (select 1 from public.disciplines where default_capacity is null) then f := f || 'discipline without cupo'::text; end if;
  f := f || public.dryrun_check('opens hours out of bounds', $q$update public.app_settings set value = '500' where key = 'reservations.opens_hours_before'$q$, '%reservation_rules_check%');
  if public.setting_int('reservations.opens_hours_before', 0) <> 24 then f := f || 'setting 24'::text; end if;

  insert into public.staff (full_name, role_id) values ('DEMO Dueño', 'owner') returning id into o;
  insert into public.staff (full_name, role_id) values ('DEMO Coach', 'coach') returning id into c;
  insert into public.staff_sedes values (o, 'bellavista'), (c, 'bellavista');
  insert into public.staff_pins (staff_id, pin_hash) values (o, extensions.crypt('4321', extensions.gen_salt('bf')));
  insert into public.staff_sessions (token_hash, staff_id, desk_id, expires_at) values
    (encode(extensions.digest('dry-o','sha256'),'hex'), o, desk_id, now() + interval '5 minutes'),
    (encode(extensions.digest('dry-c','sha256'),'hex'), c, desk_id, now() + interval '5 minutes');
  insert into public.profiles (id, full_name, role, authorized) values (u1, 'DEMO Cliente', 'client', true);
  insert into public.clients (sede_id, full_name, user_id) values ('bellavista', 'DEMO Uno', u1) returning id into k1;
  select id into plan from public.plans where sede_id = 'bellavista' and kind = 'membership' order by sort_order limit 1;
  insert into public.client_memberships (client_id, plan_id, start_date, periods_paid) values (k1, plan, public.today_cr(), 1);
  insert into public.salones (sede_id, name, capacity, sort_order) values ('bellavista', 'DEMO Chico', 1, 90) returning id into s_small;
  insert into public.salones (sede_id, name, sort_order) values ('bellavista', 'DEMO Borrar', 91) returning id into s_del;
  insert into public.disciplines (slug, name, default_capacity, sort_order) values ('demo-dry', 'DEMO Disciplina', 12, 99) returning id into d;
  f := f || public.dryrun_check('discipline needs cupo', $q$insert into public.disciplines (slug, name) values ('demo-nocupo', 'DEMO Sin cupo')$q$, '%not-null%');
  -- classes written straight in: one opens in 20 h, the other is 30 h away
  insert into public.classes (sede_id, discipline_id, salon_id, starts_at, ends_at, capacity)
    values ('bellavista', d, s_small, now() + interval '20 hours', now() + interval '21 hours', 5) returning id into c20;
  insert into public.classes (sede_id, discipline_id, salon_id, starts_at, ends_at, capacity)
    values ('bellavista', d, s_small, now() + interval '30 hours', now() + interval '31 hours', 5) returning id into c30;

  perform set_config('request.jwt.claims', desk, true);
  perform set_config('request.headers', ho, true);
  execute 'set local role authenticated';
  -- the cupo comes from the discipline, not the (smaller) salón
  cls := public.class_save(null, format('{"sede_id":"bellavista","discipline_id":"%s","salon_id":"%s","starts_at":"%s","ends_at":"%s"}',
    d, s_small, ((d1 + time '10:00') at time zone 'America/Costa_Rica'), ((d1 + time '11:00') at time zone 'America/Costa_Rica'))::jsonb);
  v := public.dryrun_value(format($q$select capacity::text from public.classes where id = %L$q$, cls));
  if v is distinct from '12' then f := f || ('one-off cupo ' || coalesce(v, 'null'))::text; end if;
  tpl := public.class_template_save(null, format('{"sede_id":"bellavista","discipline_id":"%s","salon_id":"%s","weekdays":[1,2,3,4,5,6,7],"start_time":"06:00","duration_min":60}', d, s_small)::jsonb);
  perform count(*) from public.class_slots('bellavista', d1);
  v := public.dryrun_value(format($q$select min(capacity)::text from public.classes where template_id = %L$q$, tpl));
  if v is distinct from '12' then f := f || ('template cupo ' || coalesce(v, 'null'))::text; end if;
  f := f || public.dryrun_check('staff books 30 h ahead', format($q$select public.reservation_book(%L, %L)$q$, c30, k1), 'ok:1');

  -- PIN to delete
  v := public.structure_delete_pin('salon', s_del, '0000');
  if v is distinct from 'WRONG_PIN' then f := f || ('wrong pin ' || coalesce(v, 'null'))::text; end if;
  execute 'reset role';
  if (select failed_attempts from public.staff_pins where staff_id = o) <> 1 then f := f || 'wrong pin not counted'::text; end if;
  if not exists (select 1 from public.salones where id = s_del) then f := f || 'deleted with wrong pin'::text; end if;
  execute 'set local role authenticated';
  v := public.structure_delete_pin('salon', s_del, '4321');
  if v is distinct from 'OK' then f := f || ('right pin ' || coalesce(v, 'null'))::text; end if;
  execute 'reset role';
  if exists (select 1 from public.salones where id = s_del) then f := f || 'not deleted with pin'::text; end if;
  execute 'set local role authenticated';
  perform set_config('request.headers', hc, true);
  f := f || public.dryrun_check('coach deletes', format($q$select public.structure_delete_pin('salon', %L, '4321')$q$, s_small), '%NOT_ALLOWED%');

  -- the client: 30 h ahead is too early, 20 h is fine
  perform set_config('request.headers', '{}', true);
  perform set_config('request.jwt.claims', j1, true);
  f := f || public.dryrun_check('client 30 h ahead', format($q$select public.reservation_book(%L)$q$, c30), '%TOO_EARLY%');
  f := f || public.dryrun_check('client 20 h ahead', format($q$select public.reservation_book(%L)$q$, c20), 'ok:1');
  execute 'reset role';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
  f := f || public.dryrun_check('anon delete', format($q$select public.structure_delete_pin('salon', %L, '4321')$q$, s_small), '%permission denied%');
  execute 'reset role';

  f := array_remove(f, null);
  if cardinality(f) = 0 then raise exception 'DRYRUN_OK: todas las pruebas de la 0040 pasaron'; end if;
  raise exception 'DRYRUN_FALLAS (%): %', cardinality(f), array_to_string(f, ' | ');
end $t$;

$tests$;
  exception when others then resultado := sqlerrm;
  end;
  raise exception '%', coalesce(resultado, 'DRYRUN_ABORT: sin resultado');
end
$dry$;
