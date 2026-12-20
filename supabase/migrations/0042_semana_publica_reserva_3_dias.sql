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
