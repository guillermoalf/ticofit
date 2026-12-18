-- 0039: repetitions on a block's exercise, next to its sets (Guillermo, 2026-12-18).
-- Run in the Supabase SQL editor after supabase/dry-runs/0039_dry_run.sql passes.
-- Idempotent. Depends on 0036 and 0037.
--
--   * client_routine_block_videos gains `reps`: free short text ("10", "8-12",
--     "30 s"), optional.
--   * routine_block_video_reps() sets it, like routine_block_video_sets().
--   * Both are a no-op when the exercise was already taken off the block: saving
--     its sets on blur while the X removes it raced and showed "not allowed".
--   * Assign = copy carries reps too.

-- 1. The column ----------------------------------------------------------------------------------
alter table public.client_routine_block_videos add column if not exists reps text;
alter table public.client_routine_block_videos drop constraint if exists client_routine_block_videos_reps_check;
alter table public.client_routine_block_videos add constraint client_routine_block_videos_reps_check
  check (reps is null or char_length(btrim(reps)) between 1 and 20);

-- 2. Sets: a removed exercise is a no-op ----------------------------------------------------------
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
    return;
  end if;
  perform public.routine_blocks_require(v_routine);
  if p_sets is not null and p_sets not between 1 and 30 then
    raise exception 'SETS_OUT_OF_RANGE' using errcode = '22023';
  end if;
  update public.client_routine_block_videos set sets = p_sets where id = p_video_id;
end;
$$;

-- 3. Reps (null or blank clears it) ----------------------------------------------------------------
create or replace function public.routine_block_video_reps(p_video_id uuid, p_reps text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_routine uuid;
  v_reps    text := nullif(btrim(coalesce(p_reps, '')), '');
begin
  select b.routine_id into v_routine
  from public.client_routine_block_videos v join public.client_routine_blocks b on b.id = v.block_id
  where v.id = p_video_id;
  if v_routine is null then
    return;
  end if;
  perform public.routine_blocks_require(v_routine);
  if char_length(v_reps) > 20 then
    raise exception 'REPS_TOO_LONG' using errcode = '22023';
  end if;
  update public.client_routine_block_videos set reps = v_reps where id = p_video_id;
end;
$$;

-- 4. Assign = copy, carrying sets and reps ---------------------------------------------------------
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
    insert into public.client_routine_block_videos (block_id, exercise_id, position, sets, reps)
    select v_copy, exercise_id, position, sets, reps from public.client_routine_block_videos where block_id = v_blk.id;
  end loop;
  return v_new;
end;
$$;

revoke all on function public.routine_block_video_reps(uuid, text) from public, anon;
grant execute on function public.routine_block_video_reps(uuid, text) to authenticated;
