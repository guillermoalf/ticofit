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
