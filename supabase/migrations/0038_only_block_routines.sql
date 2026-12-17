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
