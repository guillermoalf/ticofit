-- PRUEBA de la migración 0032 (geroma, salones del Café, open gym sin reserva). NO guarda nada.
-- Migración probada: sha256 27bfbda69931377a639dae12b1692de365d4f560aa27ba79bd08ee68f15aebab
--
-- Pegá TODO en el SQL Editor de Supabase y dale Run. Siempre termina en "error" para deshacer todo:
--   DRYRUN_OK ... = pasó todo · DRYRUN_FALLAS ... = encontró problemas · otro = se cayó antes
-- Copiá solo la primera línea del mensaje.

do $dry$
declare resultado text;
begin
  begin
execute $mig$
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

$mig$;
-- twice: it must be safe to re-run
execute $mig$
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

$mig$;
execute $tests$

do $t$
declare f text[] := '{}'; v text;
begin
  if (select name from public.sedes where id = 'bellavista') <> 'ticofit geroma' then f := f || 'sede name'::text; end if;
  v := (select string_agg(name, ',' order by sort_order, name) from public.salones where sede_id = 'cafe');
  if v <> 'Funcional,Salón Mova,Recovery' then f := f || ('cafe rooms ' || coalesce(v, 'null'))::text; end if;
  if (select active from public.disciplines where slug = 'open-gym') then f := f || 'open gym still active'::text; end if;
  if not exists (select 1 from public.disciplines where slug = 'pilates' and active) then f := f || 'no pilates'::text; end if;
  if (select default_capacity from public.disciplines where slug = 'reformer') <> 6 then f := f || 'reformer not 6'::text; end if;
  v := (select string_agg(d.slug || '>' || s.name, ',' order by d.slug) from public.discipline_salons ds
        join public.disciplines d on d.id = ds.discipline_id join public.salones s on s.id = ds.salon_id where ds.sede_id = 'cafe');
  if v <> 'baile>Salón Mova,barre>Salón Mova,functional>Funcional,pilates>Salón Mova,recovery>Recovery,reformer>Salón Mova,yoga>Salón Mova' then
    f := f || ('cafe defaults ' || coalesce(v, 'null'))::text; end if;
  if not exists (select 1 from public.discipline_salons ds join public.disciplines d on d.id = ds.discipline_id
                 where ds.sede_id = 'bellavista' and d.slug = 'functional') then f := f || 'geroma functional default'::text; end if;
  if exists (select 1 from public.classes c left join public.salones s on s.id = c.salon_id where s.id is null) then f := f || 'orphan class'::text; end if;
  f := array_remove(f, null);
  if cardinality(f) = 0 then raise exception 'DRYRUN_OK: todas las pruebas de la 0032 pasaron'; end if;
  raise exception 'DRYRUN_FALLAS (%): %', cardinality(f), array_to_string(f, ' | ');
end $t$;

$tests$;
  exception when others then resultado := sqlerrm;
  end;
  raise exception '%', coalesce(resultado, 'DRYRUN_ABORT: sin resultado');
end
$dry$;
