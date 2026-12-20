-- PRUEBA de la migración 0042 (semana pública y reserva 3 días antes). NO guarda nada.
-- Migración probada: sha256 fc25ed251c03507aa3d6687f1854742b1f4cdec0256af49e00fc97e9a14f2435
--
-- Pegá TODO en el SQL Editor de Supabase y dale Run. Siempre termina en "error" para deshacer todo:
--   DRYRUN_OK ... = pasó todo · DRYRUN_FALLAS ... = encontró problemas · otro = se cayó antes
-- Copiá solo la primera línea del mensaje.
do $dry$
declare resultado text;
begin
  begin
execute $mig$
-- 0042: the weekly calendar (landing and client portal) and a 3-day booking window.
--
--   * public_week(sede, monday): every class of that Monday-to-Sunday week, past
--     ones included, with its id so a click can open it to book. Anyone can read
--     it (it is the public schedule); weeks from the current one up to six ahead.
--   * Booking opens 72 hours before a class (Guillermo, 2026-12-20: memberships
--     are capped, so the club never gets too full). Change the setting to move it.
--
-- Idempotent.

update public.app_settings set value = '72' where key = 'reservations.opens_hours_before';

create or replace function public.public_week(p_sede_id text, p_monday date)
returns table (
  class_id        uuid,
  starts_at       timestamptz,
  ends_at         timestamptz,
  discipline_slug text,
  discipline_name text,
  coach_name      text,
  spots_left      integer
)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_this_monday date := public.today_cr() - (extract(isodow from public.today_cr())::integer - 1);
begin
  if p_monday is null or extract(isodow from p_monday) <> 1
     or p_monday < v_this_monday or p_monday > v_this_monday + 42 then
    raise exception 'WEEK_OUT_OF_RANGE';
  end if;
  if not exists (select 1 from public.sedes where id = p_sede_id) then
    return;
  end if;
  perform public.classes_ensure(p_sede_id, greatest(p_monday, public.today_cr()), p_monday + 6);
  return query
  select c.id, c.starts_at, c.ends_at, d.slug, d.name, split_part(st.full_name, ' ', 1),
         greatest(0, c.capacity - (select count(*)::integer from public.class_reservations r
                                    where r.class_id = c.id and r.status = 'booked'))
  from public.classes c
  join public.disciplines d on d.id = c.discipline_id
  left join public.staff st on st.id = c.coach_staff_id
  where c.sede_id = p_sede_id
    and c.status = 'scheduled'
    and (c.starts_at at time zone 'America/Costa_Rica')::date between p_monday and p_monday + 6
  order by c.starts_at, d.sort_order;
end;
$$;

revoke all on function public.public_week(text, date) from public;
grant execute on function public.public_week(text, date) to anon, authenticated;

$mig$;
execute $mig$
-- 0042: the weekly calendar (landing and client portal) and a 3-day booking window.
--
--   * public_week(sede, monday): every class of that Monday-to-Sunday week, past
--     ones included, with its id so a click can open it to book. Anyone can read
--     it (it is the public schedule); weeks from the current one up to six ahead.
--   * Booking opens 72 hours before a class (Guillermo, 2026-12-20: memberships
--     are capped, so the club never gets too full). Change the setting to move it.
--
-- Idempotent.

update public.app_settings set value = '72' where key = 'reservations.opens_hours_before';

create or replace function public.public_week(p_sede_id text, p_monday date)
returns table (
  class_id        uuid,
  starts_at       timestamptz,
  ends_at         timestamptz,
  discipline_slug text,
  discipline_name text,
  coach_name      text,
  spots_left      integer
)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_this_monday date := public.today_cr() - (extract(isodow from public.today_cr())::integer - 1);
begin
  if p_monday is null or extract(isodow from p_monday) <> 1
     or p_monday < v_this_monday or p_monday > v_this_monday + 42 then
    raise exception 'WEEK_OUT_OF_RANGE';
  end if;
  if not exists (select 1 from public.sedes where id = p_sede_id) then
    return;
  end if;
  perform public.classes_ensure(p_sede_id, greatest(p_monday, public.today_cr()), p_monday + 6);
  return query
  select c.id, c.starts_at, c.ends_at, d.slug, d.name, split_part(st.full_name, ' ', 1),
         greatest(0, c.capacity - (select count(*)::integer from public.class_reservations r
                                    where r.class_id = c.id and r.status = 'booked'))
  from public.classes c
  join public.disciplines d on d.id = c.discipline_id
  left join public.staff st on st.id = c.coach_staff_id
  where c.sede_id = p_sede_id
    and c.status = 'scheduled'
    and (c.starts_at at time zone 'America/Costa_Rica')::date between p_monday and p_monday + 6
  order by c.starts_at, d.sort_order;
end;
$$;

revoke all on function public.public_week(text, date) from public;
grant execute on function public.public_week(text, date) to anon, authenticated;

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
  s uuid; d uuid; c uuid; f text[] := '{}'; hoy date := public.today_cr();
  lunes date := public.today_cr() - (extract(isodow from public.today_cr())::integer - 1);
begin
  if public.setting_int('reservations.opens_hours_before', 0) <> 72 then f := f || 'setting 72'::text; end if;
  insert into public.salones (sede_id, name, sort_order) values ('cafe', 'DEMO Sala', 99) returning id into s;
  select id into d from public.disciplines where active order by sort_order limit 1;
  insert into public.classes (sede_id, discipline_id, salon_id, starts_at, ends_at, capacity)
    values ('cafe', d, s, ((lunes + 7) + time '05:15') at time zone 'America/Costa_Rica', ((lunes + 7) + time '06:15') at time zone 'America/Costa_Rica', 7)
    returning id into c;
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
  f := f || public.dryrun_check('anon next week', format($q$select * from public.public_week('cafe', %L) where class_id = %L and spots_left = 7$q$, lunes + 7, c), 'ok:1');
  f := f || public.dryrun_check('this week', format($q$select * from public.public_week('cafe', %L) where class_id = %L$q$, lunes, c), 'ok:0');
  f := f || public.dryrun_check('not a monday', format($q$select * from public.public_week('cafe', %L)$q$, lunes + 1), '%WEEK_OUT_OF_RANGE%');
  f := f || public.dryrun_check('past week', format($q$select * from public.public_week('cafe', %L)$q$, lunes - 7), '%WEEK_OUT_OF_RANGE%');
  f := f || public.dryrun_check('too far', format($q$select * from public.public_week('cafe', %L)$q$, lunes + 49), '%WEEK_OUT_OF_RANGE%');
  execute 'reset role';
  f := array_remove(f, null);
  if cardinality(f) = 0 then raise exception 'DRYRUN_OK: todas las pruebas de la 0042 pasaron'; end if;
  raise exception 'DRYRUN_FALLAS (%): %', cardinality(f), array_to_string(f, ' | ');
end $t$;

$tests$;
  exception when others then resultado := sqlerrm;
  end;
  raise exception '%', coalesce(resultado, 'DRYRUN_ABORT: sin resultado');
end
$dry$;
