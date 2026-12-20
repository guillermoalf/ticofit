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
