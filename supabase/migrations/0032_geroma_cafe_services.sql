-- 0032: Jeremy's December changes to the sedes and what is booked.
-- Run in the Supabase SQL editor after supabase/dry-runs/0032_dry_run.sql passes.
-- Data only. Idempotent. Depends on 0028 and 0031.
--
--   * parque bellavista is now called "ticofit geroma" (the id stays 'bellavista').
--   * Open gym is never booked, at either sede: the discipline is deactivated, so it
--     can't be scheduled (an owner can turn it back on in Salones y disciplinas).
--   * Parque del Café books three things: clases funcionales, Salón Mova (pilates,
--     barre, yoga, baile and pilates reformer, 6 machines) and recovery. Its generic
--     rooms become Funcional, Salón Mova and Recovery; Salones 4 and 5 go (empty).
--   * New discipline "Pilates" (mat), for Salón Mova.
--   * ticofit geroma books "funcional": its default room is Open gym (editable).

-- 1. Names -------------------------------------------------------------------------------------
update public.sedes set name = 'ticofit geroma', updated_at = now()
where id = 'bellavista' and name = 'ticofit parque bellavista';

-- 2. Disciplines -------------------------------------------------------------------------------
insert into public.disciplines (slug, name, default_capacity, sort_order)
values ('pilates', 'Pilates', 8, 2)
on conflict (slug) do nothing;

update public.disciplines set default_capacity = 6
where slug = 'reformer' and default_capacity = 5;

update public.disciplines set active = false
where slug = 'open-gym' and active;

-- 3. Parque del Café rooms -----------------------------------------------------------------------
update public.salones set name = 'Funcional', sort_order = 1 where sede_id = 'cafe' and name = 'Salón 1';
update public.salones set name = 'Salón Mova', sort_order = 2 where sede_id = 'cafe' and name = 'Salón 2';
update public.salones set name = 'Recovery', sort_order = 3 where sede_id = 'cafe' and name = 'Salón 3';
delete from public.salones s
where s.sede_id = 'cafe' and s.name in ('Salón 4', 'Salón 5')
  and not exists (select 1 from public.classes c where c.salon_id = s.id)
  and not exists (select 1 from public.class_templates t where t.salon_id = s.id);

-- 4. Default room per discipline -------------------------------------------------------------------
insert into public.discipline_salons (discipline_id, sede_id, salon_id)
select d.id, 'cafe', s.id
from public.disciplines d
join public.salones s on s.sede_id = 'cafe' and s.name = case
  when d.slug in ('reformer', 'pilates', 'yoga', 'barre', 'baile') then 'Salón Mova'
  when d.slug = 'functional' then 'Funcional'
  when d.slug = 'recovery' then 'Recovery'
end
on conflict (discipline_id, sede_id) do update set salon_id = excluded.salon_id;

insert into public.discipline_salons (discipline_id, sede_id, salon_id)
select d.id, 'bellavista', s.id
from public.disciplines d
join public.salones s on s.sede_id = 'bellavista' and s.name = 'Open gym'
where d.slug = 'functional'
on conflict (discipline_id, sede_id) do nothing;
