-- PRUEBA de la migración 0037 (trapecios y series en los ejercicios de un bloque). NO guarda nada.
-- Migración probada: sha256 7607142afb3e010a5a8bc2d69fa0550633cef9f72338a11f4007da589d96dbe9
--
-- Pegá TODO en el SQL Editor de Supabase y dale Run. Siempre termina en "error" para deshacer todo:
--   DRYRUN_OK ... = pasó todo · DRYRUN_FALLAS ... = encontró problemas · otro = se cayó antes
-- Copiá solo la primera línea del mensaje.

do $dry$
declare resultado text;
begin
  begin
execute $mig$
-- 0037: what the weekly-volume check needs (ticofit's routine Excel, "DÓSIS").
-- Run in the Supabase SQL editor after supabase/dry-runs/0037_dry_run.sql passes.
-- Idempotent. Depends on 0027 and 0036.
--
-- The Excel rates each muscle by its weekly SETS (≤5 suboptimal, 6–20 optimal, ≥21
-- excessive). Two things were missing for the system to do the same:
--   * Trapecios is one of the Excel's muscles; the library had none for it.
--   * Exercises pinned to a block had no sets. They get an optional `sets`, so a
--     routine by blocks is rated too (its free text stays as it is).

-- 1. Trapecios as a muscle group -------------------------------------------------------------------
alter table public.exercises drop constraint if exists exercises_library_fields_check;
alter table public.exercises add constraint exercises_library_fields_check check (
  muscle_groups <@ array['pecho','espalda','trapecios','hombros','biceps','triceps','antebrazos','core','gluteos',
                         'cuadriceps','isquiotibiales','aductores','abductores','pantorrillas',
                         'cuerpo_completo','movilidad']::text[]
  and (equipment is null or equipment in ('peso_corporal','mancuerna','barra','maquina','polea','smith',
                                          'kettlebell','banda','banco','otro'))
  and (level is null or level in ('principiante','intermedio','avanzado'))
  and (instructions is null or char_length(instructions) <= 3000)
  and (video_path is null or video_path ~ '^[0-9a-f-]{36}\.(mp4|mov|webm)$')
);

-- 2. Sets on a block's exercise ---------------------------------------------------------------------
alter table public.client_routine_block_videos add column if not exists sets smallint;
alter table public.client_routine_block_videos drop constraint if exists client_routine_block_videos_sets_check;
alter table public.client_routine_block_videos add constraint client_routine_block_videos_sets_check
  check (sets is null or sets between 1 and 30);

-- null clears it.
create or replace function public.routine_block_video_sets(p_video_id uuid, p_sets smallint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_routine uuid;
begin
  select b.routine_id into v_routine
  from public.client_routine_block_videos v join public.client_routine_blocks b on b.id = v.block_id
  where v.id = p_video_id;
  if v_routine is null then
    raise exception 'NOT_ALLOWED' using errcode = '42501';
  end if;
  perform public.routine_blocks_require(v_routine);
  if p_sets is not null and p_sets not between 1 and 30 then
    raise exception 'SETS_OUT_OF_RANGE' using errcode = '22023';
  end if;
  update public.client_routine_block_videos set sets = p_sets where id = p_video_id;
end;
$$;

-- Assign = copy, now carrying each exercise's sets.
create or replace function public.routine_blocks_copy(p_source_id uuid, p_client_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_src  public.client_routines%rowtype;
  v_new  uuid;
  v_blk  record;
  v_copy uuid;
begin
  select * into v_src from public.client_routines where id = p_source_id and structure = 'bloques';
  if v_src.id is null or not public.staff_can_routine('routines.write', p_source_id)
     or not (v_src.client_id is null or v_src.client_id = p_client_id) then
    raise exception 'NOT_ALLOWED' using errcode = '42501';
  end if;
  v_new := public.routine_blocks_create(jsonb_build_object(
    'client_id', p_client_id, 'name', v_src.name, 'notes', v_src.notes,
    'valid_weeks', coalesce(v_src.valid_weeks, 4)));
  for v_blk in select * from public.client_routine_blocks where routine_id = p_source_id order by day_label, position loop
    insert into public.client_routine_blocks (routine_id, day_label, name, position, free_text)
    values (v_new, v_blk.day_label, v_blk.name, v_blk.position, v_blk.free_text)
    returning id into v_copy;
    insert into public.client_routine_block_videos (block_id, exercise_id, position, sets)
    select v_copy, exercise_id, position, sets from public.client_routine_block_videos where block_id = v_blk.id;
  end loop;
  return v_new;
end;
$$;

revoke all on function public.routine_block_video_sets(uuid, smallint) from public, anon;
grant execute on function public.routine_block_video_sets(uuid, smallint) to authenticated;

$mig$;
execute $mig$
-- 0037: what the weekly-volume check needs (ticofit's routine Excel, "DÓSIS").
-- Run in the Supabase SQL editor after supabase/dry-runs/0037_dry_run.sql passes.
-- Idempotent. Depends on 0027 and 0036.
--
-- The Excel rates each muscle by its weekly SETS (≤5 suboptimal, 6–20 optimal, ≥21
-- excessive). Two things were missing for the system to do the same:
--   * Trapecios is one of the Excel's muscles; the library had none for it.
--   * Exercises pinned to a block had no sets. They get an optional `sets`, so a
--     routine by blocks is rated too (its free text stays as it is).

-- 1. Trapecios as a muscle group -------------------------------------------------------------------
alter table public.exercises drop constraint if exists exercises_library_fields_check;
alter table public.exercises add constraint exercises_library_fields_check check (
  muscle_groups <@ array['pecho','espalda','trapecios','hombros','biceps','triceps','antebrazos','core','gluteos',
                         'cuadriceps','isquiotibiales','aductores','abductores','pantorrillas',
                         'cuerpo_completo','movilidad']::text[]
  and (equipment is null or equipment in ('peso_corporal','mancuerna','barra','maquina','polea','smith',
                                          'kettlebell','banda','banco','otro'))
  and (level is null or level in ('principiante','intermedio','avanzado'))
  and (instructions is null or char_length(instructions) <= 3000)
  and (video_path is null or video_path ~ '^[0-9a-f-]{36}\.(mp4|mov|webm)$')
);

-- 2. Sets on a block's exercise ---------------------------------------------------------------------
alter table public.client_routine_block_videos add column if not exists sets smallint;
alter table public.client_routine_block_videos drop constraint if exists client_routine_block_videos_sets_check;
alter table public.client_routine_block_videos add constraint client_routine_block_videos_sets_check
  check (sets is null or sets between 1 and 30);

-- null clears it.
create or replace function public.routine_block_video_sets(p_video_id uuid, p_sets smallint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_routine uuid;
begin
  select b.routine_id into v_routine
  from public.client_routine_block_videos v join public.client_routine_blocks b on b.id = v.block_id
  where v.id = p_video_id;
  if v_routine is null then
    raise exception 'NOT_ALLOWED' using errcode = '42501';
  end if;
  perform public.routine_blocks_require(v_routine);
  if p_sets is not null and p_sets not between 1 and 30 then
    raise exception 'SETS_OUT_OF_RANGE' using errcode = '22023';
  end if;
  update public.client_routine_block_videos set sets = p_sets where id = p_video_id;
end;
$$;

-- Assign = copy, now carrying each exercise's sets.
create or replace function public.routine_blocks_copy(p_source_id uuid, p_client_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_src  public.client_routines%rowtype;
  v_new  uuid;
  v_blk  record;
  v_copy uuid;
begin
  select * into v_src from public.client_routines where id = p_source_id and structure = 'bloques';
  if v_src.id is null or not public.staff_can_routine('routines.write', p_source_id)
     or not (v_src.client_id is null or v_src.client_id = p_client_id) then
    raise exception 'NOT_ALLOWED' using errcode = '42501';
  end if;
  v_new := public.routine_blocks_create(jsonb_build_object(
    'client_id', p_client_id, 'name', v_src.name, 'notes', v_src.notes,
    'valid_weeks', coalesce(v_src.valid_weeks, 4)));
  for v_blk in select * from public.client_routine_blocks where routine_id = p_source_id order by day_label, position loop
    insert into public.client_routine_blocks (routine_id, day_label, name, position, free_text)
    values (v_new, v_blk.day_label, v_blk.name, v_blk.position, v_blk.free_text)
    returning id into v_copy;
    insert into public.client_routine_block_videos (block_id, exercise_id, position, sets)
    select v_copy, exercise_id, position, sets from public.client_routine_block_videos where block_id = v_blk.id;
  end loop;
  return v_new;
end;
$$;

revoke all on function public.routine_block_video_sets(uuid, smallint) from public, anon;
grant execute on function public.routine_block_video_sets(uuid, smallint) to authenticated;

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
  desk_id uuid; desk text; c uuid; k uuid; ex1 uuid; tpl uuid; b1 uuid; v uuid; r uuid;
  hc text := '{"x-staff-token":"dry-c"}';
  f text[] := '{}';
begin
  select p.id into desk_id from public.profiles p join public.desk_sedes d on d.desk_id = p.id
  where p.role::text in ('admin','desk') and p.authorized group by p.id having count(*) = 2 limit 1;
  desk := json_build_object('sub', desk_id, 'role', 'authenticated')::text;
  insert into public.staff (full_name, role_id) values ('DEMO Coach', 'coach') returning id into c;
  insert into public.staff_sedes values (c, 'bellavista');
  insert into public.staff_sessions (token_hash, staff_id, desk_id, expires_at) values
    (encode(extensions.digest('dry-c','sha256'),'hex'), c, desk_id, now() + interval '5 minutes');
  insert into public.clients (sede_id, full_name) values ('bellavista', 'DEMO Cliente') returning id into k;
  select id into ex1 from public.exercises where source = 'system' and not archived order by name limit 1;

  -- trapecios is a valid muscle now; an unknown one is still refused
  f := f || public.dryrun_check('trapecios', format($q$update public.exercises set muscle_groups = array['trapecios'] where id = %L$q$, ex1), 'ok:1');
  f := f || public.dryrun_check('unknown muscle', format($q$update public.exercises set muscle_groups = array['cuello'] where id = %L$q$, ex1), '%check constraint%');

  perform set_config('request.jwt.claims', desk, true);
  execute 'set local role authenticated';
  perform set_config('request.headers', hc, true);
  tpl := public.routine_blocks_create('{"sede_id":"bellavista","name":"DEMO Plantilla"}');
  b1 := public.routine_block_create(tpl, 'Día 1', 'Principal');
  v := public.routine_block_video_add(b1, ex1);
  perform public.routine_block_video_sets(v, 4::smallint);
  if (select sets from public.client_routine_block_videos where id = v) <> 4 then f := f || 'sets saved'::text; end if;
  f := f || public.dryrun_check('sets range', format($q$select public.routine_block_video_sets(%L, 31::smallint)$q$, v), '%SETS_OUT_OF_RANGE%');
  r := public.routine_blocks_copy(tpl, k);
  if (select v2.sets from public.client_routine_block_videos v2 join public.client_routine_blocks b on b.id = v2.block_id where b.routine_id = r) is distinct from 4::smallint then f := f || 'copy keeps sets'::text; end if;
  perform public.routine_block_video_sets(v, null);
  if (select sets from public.client_routine_block_videos where id = v) is not null then f := f || 'sets cleared'::text; end if;

  perform set_config('request.headers', '{}', true);
  f := f || public.dryrun_check('locked desk', format($q$select public.routine_block_video_sets(%L, 3::smallint)$q$, v), '%NOT_ALLOWED%');
  execute 'reset role';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
  f := f || public.dryrun_check('anon', format($q$select public.routine_block_video_sets(%L, 3::smallint)$q$, v), '%permission denied%');
  execute 'reset role';

  f := array_remove(f, null);
  if cardinality(f) = 0 then raise exception 'DRYRUN_OK: todas las pruebas de la 0037 pasaron'; end if;
  raise exception 'DRYRUN_FALLAS (%): %', cardinality(f), array_to_string(f, ' | ');
end $t$;

$tests$;
  exception when others then resultado := sqlerrm;
  end;
  raise exception '%', coalesce(resultado, 'DRYRUN_ABORT: sin resultado');
end
$dry$;
