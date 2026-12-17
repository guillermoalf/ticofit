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
