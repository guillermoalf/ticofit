-- PRUEBA de la migración 0043 (la semana completa en el landing). NO guarda nada.
-- Migración probada: sha256 e510ca1ec545bbfe934477fdf4ad235a181b8e0f4beb37ebda5032a78d2c9c5e
--
-- Pegá TODO en el SQL Editor de Supabase y dale Run. Siempre termina en "error" para deshacer todo:
--   DRYRUN_OK ... = pasó todo · DRYRUN_FALLAS ... = encontró problemas · otro = se cayó antes
-- Copiá solo la primera línea del mensaje.
do $dry$
declare resultado text;
begin
  begin
execute $mig$
-- 0043: the public week shows every configured class, the ones already past included.
--
--   classes_ensure only creates dates still ahead, so a class added on Saturday
--   night for Saturdays did not show until the next week. The landing is there to
--   show what the club offers (Guillermo, 2026-12-27): public_week now adds the
--   past hours of this week from the active weekly classes, with a null class_id
--   (nothing to open or book). Nothing is written for them.
--   A date that already has its own class (kept, moved or cancelled) is not added.
--
-- Same signature as 0042. Idempotent.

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
  select w.id, w.starts_at, w.ends_at, d.slug, d.name, split_part(st.full_name, ' ', 1), w.spots
  from (
    select c.id, c.starts_at, c.ends_at, c.discipline_id, c.coach_staff_id,
           greatest(0, c.capacity - (select count(*)::integer from public.class_reservations r
                                      where r.class_id = c.id and r.status = 'booked')) as spots
    from public.classes c
    where c.sede_id = p_sede_id
      and c.status = 'scheduled'
      and (c.starts_at at time zone 'America/Costa_Rica')::date between p_monday and p_monday + 6
    union all
    -- Past hours of this week with no class of their own.
    select null::uuid, s.starts_at, s.starts_at + make_interval(mins => t.duration_min),
           t.discipline_id, t.coach_staff_id, 0
    from public.class_templates t
    cross join generate_series(p_monday, least(p_monday + 6, public.today_cr()), interval '1 day') dd
    cross join lateral (
      select (dd::date + t.start_time + make_interval(hours => k)) at time zone 'America/Costa_Rica' as starts_at
      from generate_series(0, case when t.repeat_until is null then 0 else floor(
        extract(epoch from (t.repeat_until - t.start_time - make_interval(mins => t.duration_min))) / 3600)::integer end) k
    ) s
    where t.sede_id = p_sede_id
      and t.active
      and extract(isodow from dd)::smallint = any (t.weekdays)
      and t.valid_from <= public.today_cr()
      and dd::date <= coalesce(t.valid_until, 'infinity'::date)
      and s.starts_at <= now()
      and not exists (
        select 1 from public.classes c
        where c.template_id = t.id
          and (c.template_slot = s.starts_at
               -- The weekly class changed hour: that day keeps the one it had.
               or (t.repeat_until is null
                   and (c.template_slot at time zone 'America/Costa_Rica')::date = dd::date)))
  ) w
  join public.disciplines d on d.id = w.discipline_id
  left join public.staff st on st.id = w.coach_staff_id
  order by w.starts_at, d.sort_order;
end;
$$;

revoke all on function public.public_week(text, date) from public;
grant execute on function public.public_week(text, date) to anon, authenticated;

$mig$;
execute $mig$
-- 0043: the public week shows every configured class, the ones already past included.
--
--   classes_ensure only creates dates still ahead, so a class added on Saturday
--   night for Saturdays did not show until the next week. The landing is there to
--   show what the club offers (Guillermo, 2026-12-27): public_week now adds the
--   past hours of this week from the active weekly classes, with a null class_id
--   (nothing to open or book). Nothing is written for them.
--   A date that already has its own class (kept, moved or cancelled) is not added.
--
-- Same signature as 0042. Idempotent.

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
  select w.id, w.starts_at, w.ends_at, d.slug, d.name, split_part(st.full_name, ' ', 1), w.spots
  from (
    select c.id, c.starts_at, c.ends_at, c.discipline_id, c.coach_staff_id,
           greatest(0, c.capacity - (select count(*)::integer from public.class_reservations r
                                      where r.class_id = c.id and r.status = 'booked')) as spots
    from public.classes c
    where c.sede_id = p_sede_id
      and c.status = 'scheduled'
      and (c.starts_at at time zone 'America/Costa_Rica')::date between p_monday and p_monday + 6
    union all
    -- Past hours of this week with no class of their own.
    select null::uuid, s.starts_at, s.starts_at + make_interval(mins => t.duration_min),
           t.discipline_id, t.coach_staff_id, 0
    from public.class_templates t
    cross join generate_series(p_monday, least(p_monday + 6, public.today_cr()), interval '1 day') dd
    cross join lateral (
      select (dd::date + t.start_time + make_interval(hours => k)) at time zone 'America/Costa_Rica' as starts_at
      from generate_series(0, case when t.repeat_until is null then 0 else floor(
        extract(epoch from (t.repeat_until - t.start_time - make_interval(mins => t.duration_min))) / 3600)::integer end) k
    ) s
    where t.sede_id = p_sede_id
      and t.active
      and extract(isodow from dd)::smallint = any (t.weekdays)
      and t.valid_from <= public.today_cr()
      and dd::date <= coalesce(t.valid_until, 'infinity'::date)
      and s.starts_at <= now()
      and not exists (
        select 1 from public.classes c
        where c.template_id = t.id
          and (c.template_slot = s.starts_at
               -- The weekly class changed hour: that day keeps the one it had.
               or (t.repeat_until is null
                   and (c.template_slot at time zone 'America/Costa_Rica')::date = dd::date)))
  ) w
  join public.disciplines d on d.id = w.discipline_id
  left join public.staff st on st.id = w.coach_staff_id
  order by w.starts_at, d.sort_order;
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
  s uuid; d uuid; t uuid; c uuid; f text[] := '{}'; hoy date := public.today_cr();
  dow integer := extract(isodow from public.today_cr())::integer;
  lunes date := public.today_cr() - (extract(isodow from public.today_cr())::integer - 1);
  slot timestamptz := public.today_cr()::timestamp at time zone 'America/Costa_Rica';
  -- The demo weekly class runs at midnight, so today's is always past.
  q text := $q$select * from public.public_week('cafe', %L) where class_id is null and (starts_at at time zone 'America/Costa_Rica')::time = '00:00'$q$;
begin
  insert into public.salones (sede_id, name, sort_order) values ('cafe', 'DEMO Sala', 99) returning id into s;
  select id into d from public.disciplines where active order by sort_order limit 1;
  insert into public.class_templates (sede_id, discipline_id, salon_id, weekdays, start_time, duration_min, valid_from)
    values ('cafe', d, s, '{1,2,3,4,5,6,7}', '00:00', 15, hoy) returning id into t;
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
  f := f || public.dryrun_check('past days show', format(q, lunes), 'ok:' || dow);
  f := f || public.dryrun_check('next week has no past ones', format(q, lunes + 7), 'ok:0');
  f := f || public.dryrun_check('next week real ones', format($q$select * from public.public_week('cafe', %L) where class_id is not null and (starts_at at time zone 'America/Costa_Rica')::time = '00:00'$q$, lunes + 7), 'ok:7');
  execute 'reset role';
  if exists (select 1 from public.classes where template_id = t and starts_at <= now()) then f := f || 'wrote past classes'::text; end if;
  -- Cancelled today: not shown.
  insert into public.classes (sede_id, discipline_id, salon_id, template_id, template_slot, starts_at, ends_at, capacity, status)
    values ('cafe', d, s, t, slot, slot, slot + interval '15 min', 5, 'cancelled') returning id into c;
  f := f || public.dryrun_check('cancelled hides', format(q, lunes), 'ok:' || (dow - 1));
  -- The weekly class had another hour today: only that one shows.
  update public.classes set status = 'scheduled', template_slot = slot + interval '1 min', starts_at = slot + interval '1 min' where id = c;
  f := f || public.dryrun_check('changed hour, no duplicate', format(q, lunes), 'ok:' || (dow - 1));
  delete from public.classes where id = c;
  update public.class_templates set valid_from = hoy + 1 where id = t;
  f := f || public.dryrun_check('not started yet', format(q, lunes), 'ok:0');
  update public.class_templates set valid_from = hoy, active = false where id = t;
  f := f || public.dryrun_check('removed from the schedule', format(q, lunes), 'ok:0');
  f := f || public.dryrun_check('past week', format($q$select * from public.public_week('cafe', %L)$q$, lunes - 7), '%WEEK_OUT_OF_RANGE%');
  f := array_remove(f, null);
  if cardinality(f) = 0 then raise exception 'DRYRUN_OK: todas las pruebas de la 0043 pasaron'; end if;
  raise exception 'DRYRUN_FALLAS (%): %', cardinality(f), array_to_string(f, ' | ');
end $t$;

$tests$;
  exception when others then resultado := sqlerrm;
  end;
  raise exception '%', coalesce(resultado, 'DRYRUN_ABORT: sin resultado');
end
$dry$;
