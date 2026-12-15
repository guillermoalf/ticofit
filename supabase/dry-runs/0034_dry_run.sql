-- PRUEBA de la migración 0034 (reloj dentro del escritorio). NO guarda nada.
-- Migración probada: sha256 9788e3d0cca7f7538c0d172e87e99a79d368d9758ac0900b76470a9c9b2ef86f
--
-- Pegá TODO en el SQL Editor de Supabase y dale Run. Siempre termina en "error" para deshacer todo:
--   DRYRUN_OK ... = pasó todo · DRYRUN_FALLAS ... = encontró problemas · otro = se cayó antes
-- Copiá solo la primera línea del mensaje.

do $dry$
declare resultado text;
begin
  begin
execute $mig$
-- 0034: the time clock moves from the lock screen into the desk.
-- Run in the Supabase SQL editor after supabase/dry-runs/0034_dry_run.sql passes.
-- Idempotent. Depends on 0029.
--
-- Guillermo (2026-12): marking entry or exit is an option inside the desk, once the
-- person has picked their name and typed their PIN. staff_clock_self() clocks the
-- employee of the live PIN session (no second PIN), with the same rules as
-- staff_clock(): one open entry, a forgotten exit over 16 h is closed with a note,
-- and someone in two sedes of this desk picks one when entering.
-- staff_clock() stays for now (unused by the app) so nothing breaks mid-deploy.

create or replace function public.staff_clock_self(p_sede_id text default null)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me    uuid := public.current_staff_id();
  v_sedes text[];
  v_sede  text;
  v_open  public.staff_time_entries%rowtype;
  v_now   timestamptz := clock_timestamp();
begin
  if v_me is null then
    raise exception 'NOT_ALLOWED' using errcode = '42501';
  end if;
  select array_agg(x order by x) into v_sedes from public.staff_sede_ids() x;
  if v_sedes is null then
    raise exception 'STAFF_NOT_HERE' using errcode = '42501';
  end if;
  if p_sede_id is not null and not p_sede_id = any (v_sedes) then
    raise exception 'SEDE_NOT_ALLOWED' using errcode = '42501';
  end if;

  select * into v_open from public.staff_time_entries
  where staff_id = v_me and clock_out is null for update;

  if v_open.id is not null then
    if v_now - v_open.clock_in > interval '16 hours' then
      update public.staff_time_entries
      set note = coalesce(note || ' · ', '') || 'Sin salida marcada', clock_out = v_open.clock_in + interval '1 minute'
      where id = v_open.id;
    else
      update public.staff_time_entries set clock_out = v_now where id = v_open.id;
      return json_build_object('ok', true, 'action', 'out', 'at', v_now, 'since', v_open.clock_in);
    end if;
  end if;

  if p_sede_id is not null then
    v_sede := p_sede_id;
  elsif cardinality(v_sedes) = 1 then
    v_sede := v_sedes[1];
  else
    return json_build_object('ok', false, 'error', 'SEDE_REQUIRED', 'sedes', v_sedes);
  end if;

  insert into public.staff_time_entries (staff_id, sede_id, clock_in, source)
  values (v_me, v_sede, v_now, 'pin');
  return json_build_object('ok', true, 'action', 'in', 'at', v_now, 'sede_id', v_sede);
end;
$$;

revoke all on function public.staff_clock_self(text) from public, anon;
grant execute on function public.staff_clock_self(text) to authenticated;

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
  desk_id uuid; desk text; c uuid; y uuid; r json;
  hc text := '{"x-staff-token":"dry-c"}'; hy text := '{"x-staff-token":"dry-y"}';
  f text[] := '{}';
begin
  select p.id into desk_id from public.profiles p join public.desk_sedes d on d.desk_id = p.id
  where p.role::text in ('admin','desk') and p.authorized group by p.id having count(*) = 2 limit 1;
  if desk_id is null then raise exception 'DRYRUN_ABORT: no desk bound to both sedes'; end if;
  desk := json_build_object('sub', desk_id, 'role', 'authenticated')::text;
  insert into public.staff (full_name, role_id) values ('DEMO Coach', 'coach') returning id into c;
  insert into public.staff (full_name, role_id) values ('DEMO Dos Sedes', 'coach') returning id into y;
  insert into public.staff_sedes values (c,'bellavista'),(y,'bellavista'),(y,'cafe');
  insert into public.staff_sessions (token_hash, staff_id, desk_id, expires_at) values
    (encode(extensions.digest('dry-c','sha256'),'hex'), c, desk_id, now() + interval '5 minutes'),
    (encode(extensions.digest('dry-y','sha256'),'hex'), y, desk_id, now() + interval '5 minutes');
  perform set_config('request.jwt.claims', desk, true);
  execute 'set local role authenticated';

  perform set_config('request.headers', '{}', true);
  f := f || public.dryrun_check('locked desk', $q$select public.staff_clock_self()$q$, '%NOT_ALLOWED%');

  perform set_config('request.headers', hc, true);
  r := public.staff_clock_self();
  if r ->> 'action' is distinct from 'in' or r ->> 'sede_id' is distinct from 'bellavista' then f := f || ('clock in ' || r::text)::text; end if;
  if (select created_by_staff from public.staff_time_entries where staff_id = c) is distinct from c then f := f || 'not stamped'::text; end if;
  r := public.staff_clock_self();
  if r ->> 'action' is distinct from 'out' then f := f || ('clock out ' || r::text)::text; end if;
  f := f || public.dryrun_check('foreign sede', $q$select public.staff_clock_self('cafe')$q$, '%SEDE_NOT_ALLOWED%');

  perform set_config('request.headers', hy, true);
  r := public.staff_clock_self();
  if r ->> 'error' is distinct from 'SEDE_REQUIRED' then f := f || ('two sedes ' || r::text)::text; end if;
  r := public.staff_clock_self('cafe');
  if r ->> 'sede_id' is distinct from 'cafe' then f := f || ('picked ' || r::text)::text; end if;

  execute 'reset role';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
  f := f || public.dryrun_check('anon', $q$select public.staff_clock_self()$q$, '%permission denied%');
  execute 'reset role';

  f := array_remove(f, null);
  if cardinality(f) = 0 then raise exception 'DRYRUN_OK: todas las pruebas de la 0034 pasaron'; end if;
  raise exception 'DRYRUN_FALLAS (%): %', cardinality(f), array_to_string(f, ' | ');
end $t$;

$tests$;
  exception when others then resultado := sqlerrm;
  end;
  raise exception '%', coalesce(resultado, 'DRYRUN_ABORT: sin resultado');
end
$dry$;
