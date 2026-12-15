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
