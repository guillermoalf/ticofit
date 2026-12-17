-- PRUEBA de la migración 0038 (solo rutinas por bloques). NO guarda nada.
-- Migración probada: sha256 e02a87e2bd86887e4d74379dadd0335a44eedba9bdcfb7ebf4906444bc8712b7
--
-- Pegá TODO en el SQL Editor de Supabase y dale Run. Siempre termina en "error" para deshacer todo:
--   DRYRUN_OK ... = pasó todo · DRYRUN_FALLAS ... = encontró problemas · otro = se cayó antes
-- Copiá solo la primera línea del mensaje.

-- 0038: every routine is by blocks. The routine builder "por ejercicios" (0027:
-- days of exercises with sets/reps) is gone from the app; Guillermo asked to drop
-- it and its routines, which were all test data (2026-12-17).
-- Run in the Supabase SQL editor after supabase/dry-runs/0038_dry_run.sql passes.
-- Idempotent. Depends on 0027 and 0036.
--
--   * Routines and templates by exercises are deleted (their days and items go
--     with them by cascade).
--   * client_routines.structure stays, fixed to 'bloques': the block functions of
--     0036 still check it.
--   * routine_save() and the tables client_routine_days / client_routine_items
--     are dropped, with the one policy that read them ("client reads exercises of
--     current routine"); its block twin from 0036 stays.

-- 1. The test routines by exercises ------------------------------------------------------------
delete from public.client_routines where structure <> 'bloques';

-- 2. Only blocks from now on ----------------------------------------------------------------------
alter table public.client_routines alter column structure set default 'bloques';
alter table public.client_routines drop constraint if exists client_routines_structure_check;
alter table public.client_routines add constraint client_routines_structure_check
  check (structure = 'bloques');

-- 3. The builder by exercises ---------------------------------------------------------------------
drop policy if exists "client reads exercises of current routine" on public.exercises;
drop function if exists public.routine_save(uuid, jsonb);
drop table if exists public.client_routine_items;
drop table if exists public.client_routine_days;

-- second run: it must be idempotent
-- 0038: every routine is by blocks. The routine builder "por ejercicios" (0027:
-- days of exercises with sets/reps) is gone from the app; Guillermo asked to drop
-- it and its routines, which were all test data (2026-12-17).
-- Run in the Supabase SQL editor after supabase/dry-runs/0038_dry_run.sql passes.
-- Idempotent. Depends on 0027 and 0036.
--
--   * Routines and templates by exercises are deleted (their days and items go
--     with them by cascade).
--   * client_routines.structure stays, fixed to 'bloques': the block functions of
--     0036 still check it.
--   * routine_save() and the tables client_routine_days / client_routine_items
--     are dropped, with the one policy that read them ("client reads exercises of
--     current routine"); its block twin from 0036 stays.

-- 1. The test routines by exercises ------------------------------------------------------------
delete from public.client_routines where structure <> 'bloques';

-- 2. Only blocks from now on ----------------------------------------------------------------------
alter table public.client_routines alter column structure set default 'bloques';
alter table public.client_routines drop constraint if exists client_routines_structure_check;
alter table public.client_routines add constraint client_routines_structure_check
  check (structure = 'bloques');

-- 3. The builder by exercises ---------------------------------------------------------------------
drop policy if exists "client reads exercises of current routine" on public.exercises;
drop function if exists public.routine_save(uuid, jsonb);
drop table if exists public.client_routine_items;
drop table if exists public.client_routine_days;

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
  f text[] := '{}';
begin
  if exists (select 1 from public.client_routines where structure <> 'bloques') then f := f || 'routines by exercises left'::text; end if;
  if to_regclass('public.client_routine_days') is not null then f := f || 'client_routine_days still there'::text; end if;
  if to_regclass('public.client_routine_items') is not null then f := f || 'client_routine_items still there'::text; end if;
  if to_regprocedure('public.routine_save(uuid, jsonb)') is not null then f := f || 'routine_save still there'::text; end if;
  if exists (select 1 from pg_policy where polrelid = 'public.exercises'::regclass and polname = 'client reads exercises of current routine')
    then f := f || 'old policy still there'::text; end if;
  if not exists (select 1 from pg_policy where polrelid = 'public.exercises'::regclass and polname = 'client reads exercises of current block routine')
    then f := f || 'block policy kept'::text; end if;
  if not exists (select 1 from public.client_routines where structure = 'bloques') then f := f || 'block routines kept'::text; end if;
  if (select column_default from information_schema.columns
      where table_schema = 'public' and table_name = 'client_routines' and column_name = 'structure') <> $v$'bloques'::text$v$
    then f := f || 'default bloques'::text; end if;
  f := f || public.dryrun_check('no new routine by exercises',
    $q$insert into public.client_routines (sede_id, name, structure) values ('bellavista', 'DEMO', 'ejercicios')$q$, '%check constraint%');
  f := f || public.dryrun_check('a new routine is by blocks',
    $q$insert into public.client_routines (sede_id, name) values ('bellavista', 'DEMO')$q$, 'ok:1');

  f := array_remove(f, null);
  if cardinality(f) = 0 then raise exception 'DRYRUN_OK: todas las pruebas de la 0038 pasaron'; end if;
  raise exception 'DRYRUN_FALLAS (%): %', cardinality(f), array_to_string(f, ' | ');
end $t$;
