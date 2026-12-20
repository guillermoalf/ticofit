-- PRUEBA de la migración 0041 (horario público de todas las sedes). NO guarda nada.
-- Migración probada: sha256 b03c65a7e1bd78e4777ea027efee98864371d45c1e5dc1c624b09ca0594b765c
--
-- Pegá TODO en el SQL Editor de Supabase y dale Run. Siempre termina en "error" para deshacer todo:
--   DRYRUN_OK ... = pasó todo · DRYRUN_FALLAS ... = encontró problemas · otro = se cayó antes
-- Copiá solo la primera línea del mensaje.
do $dry$
declare resultado text;
begin
  begin
execute $mig$
-- 0041: the landing shows every sede's schedule, opened or not.
--
-- public_schedule() returned nothing for a sede that is not open yet, so the
-- classes configured for ticofit parque del café never reached the landing.
-- Now it shows whatever the system has scheduled; booking still needs the
-- sede open (reservation_book is unchanged). Idempotent.

create or replace function public.public_schedule(p_sede_id text, p_from date, p_days integer)
returns table (
  starts_at       timestamptz,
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
  v_from date := greatest(coalesce(p_from, public.today_cr()), public.today_cr());
  v_to   date := v_from + least(greatest(coalesce(p_days, 7), 1), 14) - 1;
begin
  if not exists (select 1 from public.sedes where id = p_sede_id) then
    return;
  end if;
  perform public.classes_ensure(p_sede_id, v_from, v_to);
  return query
  select c.starts_at, d.slug, d.name, split_part(st.full_name, ' ', 1),
         greatest(0, c.capacity - (select count(*)::integer from public.class_reservations r
                                    where r.class_id = c.id and r.status = 'booked'))
  from public.classes c
  join public.disciplines d on d.id = c.discipline_id
  left join public.staff st on st.id = c.coach_staff_id
  where c.sede_id = p_sede_id
    and c.status = 'scheduled'
    and c.starts_at > now()
    and (c.starts_at at time zone 'America/Costa_Rica')::date between v_from and v_to
  order by c.starts_at, d.sort_order;
end;
$$;

$mig$;
execute $mig$
-- 0041: the landing shows every sede's schedule, opened or not.
--
-- public_schedule() returned nothing for a sede that is not open yet, so the
-- classes configured for ticofit parque del café never reached the landing.
-- Now it shows whatever the system has scheduled; booking still needs the
-- sede open (reservation_book is unchanged). Idempotent.

create or replace function public.public_schedule(p_sede_id text, p_from date, p_days integer)
returns table (
  starts_at       timestamptz,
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
  v_from date := greatest(coalesce(p_from, public.today_cr()), public.today_cr());
  v_to   date := v_from + least(greatest(coalesce(p_days, 7), 1), 14) - 1;
begin
  if not exists (select 1 from public.sedes where id = p_sede_id) then
    return;
  end if;
  perform public.classes_ensure(p_sede_id, v_from, v_to);
  return query
  select c.starts_at, d.slug, d.name, split_part(st.full_name, ' ', 1),
         greatest(0, c.capacity - (select count(*)::integer from public.class_reservations r
                                    where r.class_id = c.id and r.status = 'booked'))
  from public.classes c
  join public.disciplines d on d.id = c.discipline_id
  left join public.staff st on st.id = c.coach_staff_id
  where c.sede_id = p_sede_id
    and c.status = 'scheduled'
    and c.starts_at > now()
    and (c.starts_at at time zone 'America/Costa_Rica')::date between v_from and v_to
  order by c.starts_at, d.sort_order;
end;
$$;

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
  s uuid; d uuid; f text[] := '{}'; hoy date := public.today_cr();
begin
  update public.sedes set status = 'coming_soon' where id = 'cafe';
  insert into public.salones (sede_id, name, sort_order) values ('cafe', 'DEMO Sala', 99) returning id into s;
  select id into d from public.disciplines where active order by sort_order limit 1;
  insert into public.classes (sede_id, discipline_id, salon_id, starts_at, ends_at, capacity)
    values ('cafe', d, s, now() + interval '3 hours', now() + interval '4 hours', 7);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
  f := f || public.dryrun_check('anon sees cafe', format($q$select * from public.public_schedule('cafe', %L, 7) where spots_left = 7$q$, hoy), 'ok:1');
  f := f || public.dryrun_check('unknown sede', format($q$select * from public.public_schedule('nope', %L, 7)$q$, hoy), 'ok:0');
  execute 'reset role';
  f := array_remove(f, null);
  if cardinality(f) = 0 then raise exception 'DRYRUN_OK: todas las pruebas de la 0041 pasaron'; end if;
  raise exception 'DRYRUN_FALLAS (%): %', cardinality(f), array_to_string(f, ' | ');
end $t$;

$tests$;
  exception when others then resultado := sqlerrm;
  end;
  raise exception '%', coalesce(resultado, 'DRYRUN_ABORT: sin resultado');
end
$dry$;
