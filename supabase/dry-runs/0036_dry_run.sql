-- PRUEBA de la migración 0036 (rutinas por bloques). NO guarda nada.
-- Migración probada: sha256 70bbe40642ea35248318240e16bf3fca25f2e76376a4407a721c80cb50505419
--
-- Pegá TODO en el SQL Editor de Supabase y dale Run. Siempre termina en "error" para deshacer todo:
--   DRYRUN_OK ... = pasó todo · DRYRUN_FALLAS ... = encontró problemas · otro = se cayó antes
-- Copiá solo la primera línea del mensaje.

do $dry$
declare resultado text;
begin
  begin
execute $mig$
-- 0036: routines by blocks ("Por bloques"), an optional structure next to the
-- existing exercise-by-exercise one. Additive only: nothing existing changes.
-- Run in the Supabase SQL editor after supabase/dry-runs/0036_dry_run.sql passes.
-- Idempotent. Depends on 0027.
--
-- MODEL (adapted from Sport Lab's free-text blocks to this schema)
--   * client_routines gains `structure`: 'ejercicios' (the current builder, days +
--     items with sets/reps) or 'bloques'. Templates are still the rows with no client,
--     so one pair of tables serves templates and assigned routines alike.
--   * client_routine_blocks: a day is just `day_label` ('Día 1'…), no days table.
--     A block has a `name` (Calentamiento, AMRAP… may be empty) and ONE free text.
--   * client_routine_block_videos: library exercises pinned to a block so their video
--     shows as a chip. The video itself stays on the exercise row. exercise_id is
--     ON DELETE RESTRICT: removing a library exercise never guts a client's routine.
--   * Writes go through security-definer functions that check the PIN session and
--     routines.write, like routine_save(). Clients only read their current routine.
--   * Assigning a template = COPY (routine_blocks_copy): blocks and videos are cloned
--     in one transaction, so a failure leaves nothing half-copied.

-- 1. Structure ---------------------------------------------------------------------------------
alter table public.client_routines add column if not exists structure text not null default 'ejercicios';
alter table public.client_routines drop constraint if exists client_routines_structure_check;
alter table public.client_routines add constraint client_routines_structure_check
  check (structure in ('ejercicios', 'bloques'));

-- 2. Blocks and their videos -------------------------------------------------------------------
create table if not exists public.client_routine_blocks (
  id         uuid primary key default gen_random_uuid(),
  routine_id uuid not null references public.client_routines (id) on delete cascade,
  day_label  text not null default 'Día 1' check (char_length(btrim(day_label)) between 1 and 40),
  name       text not null default '' check (char_length(name) <= 60),
  position   integer not null default 0,
  free_text  text check (char_length(free_text) <= 5000),
  created_at timestamptz not null default now()
);
create index if not exists client_routine_blocks_routine_idx
  on public.client_routine_blocks (routine_id, day_label, position);

create table if not exists public.client_routine_block_videos (
  id          uuid primary key default gen_random_uuid(),
  block_id    uuid not null references public.client_routine_blocks (id) on delete cascade,
  exercise_id uuid not null references public.exercises (id) on delete restrict,
  position    integer not null default 0,
  unique (block_id, exercise_id)
);
create index if not exists client_routine_block_videos_block_idx
  on public.client_routine_block_videos (block_id, position);
create index if not exists client_routine_block_videos_exercise_idx
  on public.client_routine_block_videos (exercise_id);

-- 3. Helpers ------------------------------------------------------------------------------------
-- Gate for every block write: routines.write on a 'bloques' routine. Touches the routine
-- so its updated_at/updated_by show the last edit.
create or replace function public.routine_blocks_require(p_routine_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.client_routines where id = p_routine_id and structure = 'bloques')
     or not public.staff_can_routine('routines.write', p_routine_id) then
    raise exception 'NOT_ALLOWED' using errcode = '42501';
  end if;
  update public.client_routines set updated_at = now() where id = p_routine_id;
end;
$$;

-- 4. Routine (create, metadata) -------------------------------------------------------------------
-- p_data: {client_id? | sede_id?, name, notes?, valid_from?, valid_weeks?}
create or replace function public.routine_blocks_create(p_data jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_client uuid := nullif(p_data ->> 'client_id', '')::uuid;
  v_sede   text;
  v_name   text := btrim(coalesce(p_data ->> 'name', ''));
  v_staff  uuid := public.current_staff_id();
  v_id     uuid;
begin
  if char_length(v_name) not between 2 and 80 then
    raise exception 'NAME_REQUIRED' using errcode = '22023';
  end if;
  if v_client is not null then
    if not public.staff_can_client('routines.write', v_client) then
      raise exception 'NOT_ALLOWED' using errcode = '42501';
    end if;
    select sede_id into v_sede from public.clients where id = v_client;
  else
    v_sede := p_data ->> 'sede_id';
    if not coalesce(public.staff_can('routines.write'), false)
       or v_sede is null or v_sede not in (select public.staff_sede_ids()) then
      raise exception 'NOT_ALLOWED' using errcode = '42501';
    end if;
  end if;

  insert into public.client_routines
    (client_id, sede_id, name, notes, valid_from, valid_weeks, assigned_at, assigned_by_staff,
     created_by_staff, updated_by_staff, structure)
  values (
    v_client, v_sede, v_name, nullif(btrim(p_data ->> 'notes'), ''),
    case when v_client is null then null else coalesce((p_data ->> 'valid_from')::date, public.today_cr()) end,
    case when v_client is null then null else coalesce((p_data ->> 'valid_weeks')::smallint, 4) end,
    case when v_client is null then null else clock_timestamp() end,
    case when v_client is null then null else v_staff end,
    v_staff, v_staff, 'bloques')
  returning id into v_id;
  return v_id;
end;
$$;

-- p_data: {name?, notes?, valid_from?, valid_weeks?} — only the keys present change.
create or replace function public.routine_blocks_meta(p_routine_id uuid, p_data jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.routine_blocks_require(p_routine_id);
  if p_data ? 'name' and char_length(btrim(p_data ->> 'name')) not between 2 and 80 then
    raise exception 'NAME_REQUIRED' using errcode = '22023';
  end if;
  update public.client_routines set
    name = case when p_data ? 'name' then btrim(p_data ->> 'name') else name end,
    notes = case when p_data ? 'notes' then nullif(btrim(p_data ->> 'notes'), '') else notes end,
    valid_from = case when client_id is not null and p_data ? 'valid_from'
                      then coalesce((p_data ->> 'valid_from')::date, valid_from) else valid_from end,
    valid_weeks = case when client_id is not null and p_data ? 'valid_weeks'
                       then coalesce((p_data ->> 'valid_weeks')::smallint, valid_weeks) else valid_weeks end,
    updated_by_staff = public.current_staff_id()
  where id = p_routine_id;
end;
$$;

-- 5. Blocks ----------------------------------------------------------------------------------------
-- New block at the end of its day.
create or replace function public.routine_block_create(p_routine_id uuid, p_day_label text, p_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  perform public.routine_blocks_require(p_routine_id);
  if char_length(btrim(coalesce(p_day_label, ''))) not between 1 and 40 then
    raise exception 'DAY_REQUIRED' using errcode = '22023';
  end if;
  insert into public.client_routine_blocks (routine_id, day_label, name, position)
  values (p_routine_id, btrim(p_day_label), left(btrim(coalesce(p_name, '')), 60),
          coalesce((select max(position) + 1 from public.client_routine_blocks
                    where routine_id = p_routine_id and day_label = btrim(p_day_label)), 0))
  returning id into v_id;
  return v_id;
end;
$$;

-- p_data: {name?, free_text?} — only the keys present change. Empty text is stored as null.
create or replace function public.routine_block_update(p_block_id uuid, p_data jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_routine uuid;
begin
  select routine_id into v_routine from public.client_routine_blocks where id = p_block_id;
  if v_routine is null then
    raise exception 'NOT_ALLOWED' using errcode = '42501';
  end if;
  perform public.routine_blocks_require(v_routine);
  update public.client_routine_blocks set
    name = case when p_data ? 'name' then left(btrim(coalesce(p_data ->> 'name', '')), 60) else name end,
    free_text = case when p_data ? 'free_text' then nullif(btrim(p_data ->> 'free_text'), '') else free_text end
  where id = p_block_id;
end;
$$;

create or replace function public.routine_block_delete(p_block_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_routine uuid;
begin
  select routine_id into v_routine from public.client_routine_blocks where id = p_block_id;
  if v_routine is null then
    raise exception 'NOT_ALLOWED' using errcode = '42501';
  end if;
  perform public.routine_blocks_require(v_routine);
  delete from public.client_routine_blocks where id = p_block_id;
end;
$$;

-- The day's blocks in the given order (ids of other days or routines are ignored).
create or replace function public.routine_blocks_reorder(p_routine_id uuid, p_day_label text, p_ids uuid[])
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.routine_blocks_require(p_routine_id);
  update public.client_routine_blocks b
  set position = o.ord - 1
  from unnest(p_ids) with ordinality as o(id, ord)
  where b.id = o.id and b.routine_id = p_routine_id and b.day_label = p_day_label;
end;
$$;

-- Renames a day by moving its blocks; into an existing day they go after its blocks.
create or replace function public.routine_day_rename(p_routine_id uuid, p_old text, p_new text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_base int;
begin
  perform public.routine_blocks_require(p_routine_id);
  if char_length(btrim(coalesce(p_new, ''))) not between 1 and 40 then
    raise exception 'DAY_REQUIRED' using errcode = '22023';
  end if;
  if btrim(p_new) = p_old then
    return;
  end if;
  select coalesce(max(position) + 1, 0) into v_base
  from public.client_routine_blocks where routine_id = p_routine_id and day_label = btrim(p_new);
  update public.client_routine_blocks b
  set day_label = btrim(p_new), position = v_base + o.rn - 1
  from (select id, row_number() over (order by position, created_at) as rn
        from public.client_routine_blocks where routine_id = p_routine_id and day_label = p_old) o
  where b.id = o.id;
end;
$$;

-- 6. Videos ---------------------------------------------------------------------------------------
create or replace function public.routine_block_video_add(p_block_id uuid, p_exercise_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_routine uuid;
  v_id      uuid;
begin
  select routine_id into v_routine from public.client_routine_blocks where id = p_block_id;
  if v_routine is null then
    raise exception 'NOT_ALLOWED' using errcode = '42501';
  end if;
  perform public.routine_blocks_require(v_routine);
  if not exists (select 1 from public.exercises x where x.id = p_exercise_id
                 and x.source in ('system', 'staff') and not x.archived) then
    raise exception 'EXERCISE_NOT_AVAILABLE' using errcode = '22023';
  end if;
  if exists (select 1 from public.client_routine_block_videos where block_id = p_block_id and exercise_id = p_exercise_id) then
    raise exception 'VIDEO_ALREADY_THERE' using errcode = '22023';
  end if;
  insert into public.client_routine_block_videos (block_id, exercise_id, position)
  values (p_block_id, p_exercise_id,
          coalesce((select max(position) + 1 from public.client_routine_block_videos where block_id = p_block_id), 0))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.routine_block_video_remove(p_video_id uuid)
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
  delete from public.client_routine_block_videos where id = p_video_id;
end;
$$;

-- 7. Assign = copy ----------------------------------------------------------------------------------
-- Copies a 'bloques' template (or another of this client's routines) into a new routine
-- for the client, blocks and videos included, in one transaction.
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
    insert into public.client_routine_block_videos (block_id, exercise_id, position)
    select v_copy, exercise_id, position from public.client_routine_block_videos where block_id = v_blk.id;
  end loop;
  return v_new;
end;
$$;

-- 8. RLS: read like the routine's days; no direct writes ---------------------------------------------
alter table public.client_routine_blocks       enable row level security;
alter table public.client_routine_block_videos enable row level security;

drop policy if exists "staff or client reads blocks" on public.client_routine_blocks;
create policy "staff or client reads blocks" on public.client_routine_blocks for select to authenticated
  using (public.is_own_current_routine(routine_id) or public.staff_can_routine('clients.read', routine_id)
         or public.staff_can_routine('routines.write', routine_id));

drop policy if exists "staff or client reads block videos" on public.client_routine_block_videos;
create policy "staff or client reads block videos" on public.client_routine_block_videos for select to authenticated
  using (exists (
    select 1 from public.client_routine_blocks b
    where b.id = client_routine_block_videos.block_id
      and (public.is_own_current_routine(b.routine_id) or public.staff_can_routine('clients.read', b.routine_id)
           or public.staff_can_routine('routines.write', b.routine_id))
  ));

-- The client reads the exercises pinned to their current routine's blocks (name + video).
drop policy if exists "client reads exercises of current block routine" on public.exercises;
create policy "client reads exercises of current block routine" on public.exercises for select to authenticated
  using (exists (
    select 1 from public.client_routine_block_videos v
    join public.client_routine_blocks b on b.id = v.block_id
    where v.exercise_id = exercises.id and public.is_own_current_routine(b.routine_id)
  ));

revoke all on public.client_routine_blocks, public.client_routine_block_videos from public, anon, authenticated;
grant select on public.client_routine_blocks, public.client_routine_block_videos to authenticated;
grant all on public.client_routine_blocks, public.client_routine_block_videos to service_role;

revoke all on function public.routine_blocks_require(uuid) from public, anon, authenticated;
revoke all on function
  public.routine_blocks_create(jsonb), public.routine_blocks_meta(uuid, jsonb),
  public.routine_block_create(uuid, text, text), public.routine_block_update(uuid, jsonb),
  public.routine_block_delete(uuid), public.routine_blocks_reorder(uuid, text, uuid[]),
  public.routine_day_rename(uuid, text, text), public.routine_block_video_add(uuid, uuid),
  public.routine_block_video_remove(uuid), public.routine_blocks_copy(uuid, uuid)
  from public, anon;
grant execute on function
  public.routine_blocks_create(jsonb), public.routine_blocks_meta(uuid, jsonb),
  public.routine_block_create(uuid, text, text), public.routine_block_update(uuid, jsonb),
  public.routine_block_delete(uuid), public.routine_blocks_reorder(uuid, text, uuid[]),
  public.routine_day_rename(uuid, text, text), public.routine_block_video_add(uuid, uuid),
  public.routine_block_video_remove(uuid), public.routine_blocks_copy(uuid, uuid)
  to authenticated;

$mig$;
execute $mig$
-- 0036: routines by blocks ("Por bloques"), an optional structure next to the
-- existing exercise-by-exercise one. Additive only: nothing existing changes.
-- Run in the Supabase SQL editor after supabase/dry-runs/0036_dry_run.sql passes.
-- Idempotent. Depends on 0027.
--
-- MODEL (adapted from Sport Lab's free-text blocks to this schema)
--   * client_routines gains `structure`: 'ejercicios' (the current builder, days +
--     items with sets/reps) or 'bloques'. Templates are still the rows with no client,
--     so one pair of tables serves templates and assigned routines alike.
--   * client_routine_blocks: a day is just `day_label` ('Día 1'…), no days table.
--     A block has a `name` (Calentamiento, AMRAP… may be empty) and ONE free text.
--   * client_routine_block_videos: library exercises pinned to a block so their video
--     shows as a chip. The video itself stays on the exercise row. exercise_id is
--     ON DELETE RESTRICT: removing a library exercise never guts a client's routine.
--   * Writes go through security-definer functions that check the PIN session and
--     routines.write, like routine_save(). Clients only read their current routine.
--   * Assigning a template = COPY (routine_blocks_copy): blocks and videos are cloned
--     in one transaction, so a failure leaves nothing half-copied.

-- 1. Structure ---------------------------------------------------------------------------------
alter table public.client_routines add column if not exists structure text not null default 'ejercicios';
alter table public.client_routines drop constraint if exists client_routines_structure_check;
alter table public.client_routines add constraint client_routines_structure_check
  check (structure in ('ejercicios', 'bloques'));

-- 2. Blocks and their videos -------------------------------------------------------------------
create table if not exists public.client_routine_blocks (
  id         uuid primary key default gen_random_uuid(),
  routine_id uuid not null references public.client_routines (id) on delete cascade,
  day_label  text not null default 'Día 1' check (char_length(btrim(day_label)) between 1 and 40),
  name       text not null default '' check (char_length(name) <= 60),
  position   integer not null default 0,
  free_text  text check (char_length(free_text) <= 5000),
  created_at timestamptz not null default now()
);
create index if not exists client_routine_blocks_routine_idx
  on public.client_routine_blocks (routine_id, day_label, position);

create table if not exists public.client_routine_block_videos (
  id          uuid primary key default gen_random_uuid(),
  block_id    uuid not null references public.client_routine_blocks (id) on delete cascade,
  exercise_id uuid not null references public.exercises (id) on delete restrict,
  position    integer not null default 0,
  unique (block_id, exercise_id)
);
create index if not exists client_routine_block_videos_block_idx
  on public.client_routine_block_videos (block_id, position);
create index if not exists client_routine_block_videos_exercise_idx
  on public.client_routine_block_videos (exercise_id);

-- 3. Helpers ------------------------------------------------------------------------------------
-- Gate for every block write: routines.write on a 'bloques' routine. Touches the routine
-- so its updated_at/updated_by show the last edit.
create or replace function public.routine_blocks_require(p_routine_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.client_routines where id = p_routine_id and structure = 'bloques')
     or not public.staff_can_routine('routines.write', p_routine_id) then
    raise exception 'NOT_ALLOWED' using errcode = '42501';
  end if;
  update public.client_routines set updated_at = now() where id = p_routine_id;
end;
$$;

-- 4. Routine (create, metadata) -------------------------------------------------------------------
-- p_data: {client_id? | sede_id?, name, notes?, valid_from?, valid_weeks?}
create or replace function public.routine_blocks_create(p_data jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_client uuid := nullif(p_data ->> 'client_id', '')::uuid;
  v_sede   text;
  v_name   text := btrim(coalesce(p_data ->> 'name', ''));
  v_staff  uuid := public.current_staff_id();
  v_id     uuid;
begin
  if char_length(v_name) not between 2 and 80 then
    raise exception 'NAME_REQUIRED' using errcode = '22023';
  end if;
  if v_client is not null then
    if not public.staff_can_client('routines.write', v_client) then
      raise exception 'NOT_ALLOWED' using errcode = '42501';
    end if;
    select sede_id into v_sede from public.clients where id = v_client;
  else
    v_sede := p_data ->> 'sede_id';
    if not coalesce(public.staff_can('routines.write'), false)
       or v_sede is null or v_sede not in (select public.staff_sede_ids()) then
      raise exception 'NOT_ALLOWED' using errcode = '42501';
    end if;
  end if;

  insert into public.client_routines
    (client_id, sede_id, name, notes, valid_from, valid_weeks, assigned_at, assigned_by_staff,
     created_by_staff, updated_by_staff, structure)
  values (
    v_client, v_sede, v_name, nullif(btrim(p_data ->> 'notes'), ''),
    case when v_client is null then null else coalesce((p_data ->> 'valid_from')::date, public.today_cr()) end,
    case when v_client is null then null else coalesce((p_data ->> 'valid_weeks')::smallint, 4) end,
    case when v_client is null then null else clock_timestamp() end,
    case when v_client is null then null else v_staff end,
    v_staff, v_staff, 'bloques')
  returning id into v_id;
  return v_id;
end;
$$;

-- p_data: {name?, notes?, valid_from?, valid_weeks?} — only the keys present change.
create or replace function public.routine_blocks_meta(p_routine_id uuid, p_data jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.routine_blocks_require(p_routine_id);
  if p_data ? 'name' and char_length(btrim(p_data ->> 'name')) not between 2 and 80 then
    raise exception 'NAME_REQUIRED' using errcode = '22023';
  end if;
  update public.client_routines set
    name = case when p_data ? 'name' then btrim(p_data ->> 'name') else name end,
    notes = case when p_data ? 'notes' then nullif(btrim(p_data ->> 'notes'), '') else notes end,
    valid_from = case when client_id is not null and p_data ? 'valid_from'
                      then coalesce((p_data ->> 'valid_from')::date, valid_from) else valid_from end,
    valid_weeks = case when client_id is not null and p_data ? 'valid_weeks'
                       then coalesce((p_data ->> 'valid_weeks')::smallint, valid_weeks) else valid_weeks end,
    updated_by_staff = public.current_staff_id()
  where id = p_routine_id;
end;
$$;

-- 5. Blocks ----------------------------------------------------------------------------------------
-- New block at the end of its day.
create or replace function public.routine_block_create(p_routine_id uuid, p_day_label text, p_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  perform public.routine_blocks_require(p_routine_id);
  if char_length(btrim(coalesce(p_day_label, ''))) not between 1 and 40 then
    raise exception 'DAY_REQUIRED' using errcode = '22023';
  end if;
  insert into public.client_routine_blocks (routine_id, day_label, name, position)
  values (p_routine_id, btrim(p_day_label), left(btrim(coalesce(p_name, '')), 60),
          coalesce((select max(position) + 1 from public.client_routine_blocks
                    where routine_id = p_routine_id and day_label = btrim(p_day_label)), 0))
  returning id into v_id;
  return v_id;
end;
$$;

-- p_data: {name?, free_text?} — only the keys present change. Empty text is stored as null.
create or replace function public.routine_block_update(p_block_id uuid, p_data jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_routine uuid;
begin
  select routine_id into v_routine from public.client_routine_blocks where id = p_block_id;
  if v_routine is null then
    raise exception 'NOT_ALLOWED' using errcode = '42501';
  end if;
  perform public.routine_blocks_require(v_routine);
  update public.client_routine_blocks set
    name = case when p_data ? 'name' then left(btrim(coalesce(p_data ->> 'name', '')), 60) else name end,
    free_text = case when p_data ? 'free_text' then nullif(btrim(p_data ->> 'free_text'), '') else free_text end
  where id = p_block_id;
end;
$$;

create or replace function public.routine_block_delete(p_block_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_routine uuid;
begin
  select routine_id into v_routine from public.client_routine_blocks where id = p_block_id;
  if v_routine is null then
    raise exception 'NOT_ALLOWED' using errcode = '42501';
  end if;
  perform public.routine_blocks_require(v_routine);
  delete from public.client_routine_blocks where id = p_block_id;
end;
$$;

-- The day's blocks in the given order (ids of other days or routines are ignored).
create or replace function public.routine_blocks_reorder(p_routine_id uuid, p_day_label text, p_ids uuid[])
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.routine_blocks_require(p_routine_id);
  update public.client_routine_blocks b
  set position = o.ord - 1
  from unnest(p_ids) with ordinality as o(id, ord)
  where b.id = o.id and b.routine_id = p_routine_id and b.day_label = p_day_label;
end;
$$;

-- Renames a day by moving its blocks; into an existing day they go after its blocks.
create or replace function public.routine_day_rename(p_routine_id uuid, p_old text, p_new text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_base int;
begin
  perform public.routine_blocks_require(p_routine_id);
  if char_length(btrim(coalesce(p_new, ''))) not between 1 and 40 then
    raise exception 'DAY_REQUIRED' using errcode = '22023';
  end if;
  if btrim(p_new) = p_old then
    return;
  end if;
  select coalesce(max(position) + 1, 0) into v_base
  from public.client_routine_blocks where routine_id = p_routine_id and day_label = btrim(p_new);
  update public.client_routine_blocks b
  set day_label = btrim(p_new), position = v_base + o.rn - 1
  from (select id, row_number() over (order by position, created_at) as rn
        from public.client_routine_blocks where routine_id = p_routine_id and day_label = p_old) o
  where b.id = o.id;
end;
$$;

-- 6. Videos ---------------------------------------------------------------------------------------
create or replace function public.routine_block_video_add(p_block_id uuid, p_exercise_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_routine uuid;
  v_id      uuid;
begin
  select routine_id into v_routine from public.client_routine_blocks where id = p_block_id;
  if v_routine is null then
    raise exception 'NOT_ALLOWED' using errcode = '42501';
  end if;
  perform public.routine_blocks_require(v_routine);
  if not exists (select 1 from public.exercises x where x.id = p_exercise_id
                 and x.source in ('system', 'staff') and not x.archived) then
    raise exception 'EXERCISE_NOT_AVAILABLE' using errcode = '22023';
  end if;
  if exists (select 1 from public.client_routine_block_videos where block_id = p_block_id and exercise_id = p_exercise_id) then
    raise exception 'VIDEO_ALREADY_THERE' using errcode = '22023';
  end if;
  insert into public.client_routine_block_videos (block_id, exercise_id, position)
  values (p_block_id, p_exercise_id,
          coalesce((select max(position) + 1 from public.client_routine_block_videos where block_id = p_block_id), 0))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.routine_block_video_remove(p_video_id uuid)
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
  delete from public.client_routine_block_videos where id = p_video_id;
end;
$$;

-- 7. Assign = copy ----------------------------------------------------------------------------------
-- Copies a 'bloques' template (or another of this client's routines) into a new routine
-- for the client, blocks and videos included, in one transaction.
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
    insert into public.client_routine_block_videos (block_id, exercise_id, position)
    select v_copy, exercise_id, position from public.client_routine_block_videos where block_id = v_blk.id;
  end loop;
  return v_new;
end;
$$;

-- 8. RLS: read like the routine's days; no direct writes ---------------------------------------------
alter table public.client_routine_blocks       enable row level security;
alter table public.client_routine_block_videos enable row level security;

drop policy if exists "staff or client reads blocks" on public.client_routine_blocks;
create policy "staff or client reads blocks" on public.client_routine_blocks for select to authenticated
  using (public.is_own_current_routine(routine_id) or public.staff_can_routine('clients.read', routine_id)
         or public.staff_can_routine('routines.write', routine_id));

drop policy if exists "staff or client reads block videos" on public.client_routine_block_videos;
create policy "staff or client reads block videos" on public.client_routine_block_videos for select to authenticated
  using (exists (
    select 1 from public.client_routine_blocks b
    where b.id = client_routine_block_videos.block_id
      and (public.is_own_current_routine(b.routine_id) or public.staff_can_routine('clients.read', b.routine_id)
           or public.staff_can_routine('routines.write', b.routine_id))
  ));

-- The client reads the exercises pinned to their current routine's blocks (name + video).
drop policy if exists "client reads exercises of current block routine" on public.exercises;
create policy "client reads exercises of current block routine" on public.exercises for select to authenticated
  using (exists (
    select 1 from public.client_routine_block_videos v
    join public.client_routine_blocks b on b.id = v.block_id
    where v.exercise_id = exercises.id and public.is_own_current_routine(b.routine_id)
  ));

revoke all on public.client_routine_blocks, public.client_routine_block_videos from public, anon, authenticated;
grant select on public.client_routine_blocks, public.client_routine_block_videos to authenticated;
grant all on public.client_routine_blocks, public.client_routine_block_videos to service_role;

revoke all on function public.routine_blocks_require(uuid) from public, anon, authenticated;
revoke all on function
  public.routine_blocks_create(jsonb), public.routine_blocks_meta(uuid, jsonb),
  public.routine_block_create(uuid, text, text), public.routine_block_update(uuid, jsonb),
  public.routine_block_delete(uuid), public.routine_blocks_reorder(uuid, text, uuid[]),
  public.routine_day_rename(uuid, text, text), public.routine_block_video_add(uuid, uuid),
  public.routine_block_video_remove(uuid), public.routine_blocks_copy(uuid, uuid)
  from public, anon;
grant execute on function
  public.routine_blocks_create(jsonb), public.routine_blocks_meta(uuid, jsonb),
  public.routine_block_create(uuid, text, text), public.routine_block_update(uuid, jsonb),
  public.routine_block_delete(uuid), public.routine_blocks_reorder(uuid, text, uuid[]),
  public.routine_day_rename(uuid, text, text), public.routine_block_video_add(uuid, uuid),
  public.routine_block_video_remove(uuid), public.routine_blocks_copy(uuid, uuid)
  to authenticated;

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
  desk_id uuid; desk text; c uuid; u1 uuid := gen_random_uuid(); j1 text; k uuid; ex1 uuid; ex2 uuid;
  tpl uuid; b1 uuid; b2 uuid; b3 uuid; r uuid; v uuid; old_ex uuid;
  hc text := '{"x-staff-token":"dry-c"}';
  f text[] := '{}'; s text;
begin
  select p.id into desk_id from public.profiles p join public.desk_sedes d on d.desk_id = p.id
  where p.role::text in ('admin','desk') and p.authorized group by p.id having count(*) = 2 limit 1;
  desk := json_build_object('sub', desk_id, 'role', 'authenticated')::text;
  j1 := json_build_object('sub', u1, 'role', 'authenticated')::text;
  insert into public.staff (full_name, role_id) values ('DEMO Coach', 'coach') returning id into c;
  insert into public.staff_sedes values (c, 'bellavista');
  insert into public.staff_sessions (token_hash, staff_id, desk_id, expires_at) values
    (encode(extensions.digest('dry-c','sha256'),'hex'), c, desk_id, now() + interval '5 minutes');
  insert into public.profiles (id, full_name, role, authorized) values (u1, 'DEMO Cliente', 'client', true);
  insert into public.clients (sede_id, full_name, user_id) values ('bellavista', 'DEMO Cliente', u1) returning id into k;
  select id into ex1 from public.exercises where source = 'system' and not archived order by name limit 1;
  select id into ex2 from public.exercises where source = 'system' and not archived order by name offset 1 limit 1;
  -- an old exercise-based routine for the client
  insert into public.client_routines (client_id, sede_id, name, valid_from, valid_weeks, assigned_at)
  values (k, 'bellavista', 'DEMO Vieja', public.today_cr(), 4, now() - interval '1 day') returning id into old_ex;

  if (select structure from public.client_routines where id = old_ex) <> 'ejercicios' then f := f || 'default structure'::text; end if;

  perform set_config('request.jwt.claims', desk, true);
  execute 'set local role authenticated';
  perform set_config('request.headers', hc, true);

  -- template by blocks
  tpl := public.routine_blocks_create('{"sede_id":"bellavista","name":"DEMO Plantilla"}');
  if (select structure || coalesce(client_id::text, '-') from public.client_routines where id = tpl) <> 'bloques-' then f := f || 'template shape'::text; end if;
  b1 := public.routine_block_create(tpl, 'Día 1', 'Calentamiento');
  b2 := public.routine_block_create(tpl, 'Día 1', 'Principal');
  b3 := public.routine_block_create(tpl, 'Día 2', '');
  if (select position from public.client_routine_blocks where id = b2) <> 1 then f := f || 'append position'::text; end if;
  perform public.routine_block_update(b1, '{"free_text":"  5 rotación externa / x3  "}');
  if (select free_text from public.client_routine_blocks where id = b1) <> '5 rotación externa / x3' then f := f || 'text trim'::text; end if;
  perform public.routine_block_update(b1, '{"free_text":"   "}');
  if (select free_text from public.client_routine_blocks where id = b1) is not null then f := f || 'empty text not null'::text; end if;
  perform public.routine_block_update(b1, '{"free_text":"5 rotación externa / x3"}');
  v := public.routine_block_video_add(b1, ex1);
  perform public.routine_block_video_add(b1, ex2);
  f := f || public.dryrun_check('duplicate video', format($q$select public.routine_block_video_add(%L, %L)$q$, b1, ex1), '%VIDEO_ALREADY_THERE%');
  perform public.routine_blocks_reorder(tpl, 'Día 1', array[b2, b1]);
  if (select position from public.client_routine_blocks where id = b1) <> 1 then f := f || 'reorder'::text; end if;
  perform public.routine_day_rename(tpl, 'Día 2', 'Día 1');
  if (select day_label || position from public.client_routine_blocks where id = b3) <> 'Día 12' then f := f || ('merge day ' || (select day_label || position from public.client_routine_blocks where id = b3))::text; end if;
  f := f || public.dryrun_check('exercise routine refuses blocks', format($q$select public.routine_block_create(%L, 'Día 1', 'X')$q$, old_ex), '%NOT_ALLOWED%');
  f := f || public.dryrun_check('short name', $q$select public.routine_blocks_create('{"sede_id":"bellavista","name":"x"}')$q$, '%NAME_REQUIRED%');

  -- assign = copy
  r := public.routine_blocks_copy(tpl, k);
  if (select count(*) from public.client_routine_blocks where routine_id = r) <> 3 then f := f || 'copied blocks'::text; end if;
  if (select count(*) from public.client_routine_block_videos v join public.client_routine_blocks b on b.id = v.block_id where b.routine_id = r) <> 2 then f := f || 'copied videos'::text; end if;
  if public.current_routine_id(k) is distinct from r then f := f || 'copy not current'::text; end if;
  if (select assigned_by_staff from public.client_routines where id = r) is distinct from c then f := f || 'assigned_by'::text; end if;
  perform public.routine_block_update(b1, '{"free_text":"cambio en plantilla"}');
  if exists (select 1 from public.client_routine_blocks where routine_id = r and free_text = 'cambio en plantilla') then f := f || 'copy shares rows'::text; end if;
  perform public.routine_blocks_meta(r, '{"name":"DEMO Rutina","valid_weeks":"6"}');
  if (select name || valid_weeks from public.client_routines where id = r) <> 'DEMO Rutina6' then f := f || 'meta'::text; end if;

  -- the client: reads their current blocks, videos and exercises; writes nothing
  perform set_config('request.headers', '{}', true);
  perform set_config('request.jwt.claims', j1, true);
  s := public.dryrun_value(format($q$select count(*)::text from public.client_routine_blocks where routine_id = %L$q$, r));
  if s <> '3' then f := f || ('client blocks ' || s)::text; end if;
  s := public.dryrun_value($q$select count(*)::text from public.client_routine_block_videos$q$);
  if s <> '2' then f := f || ('client videos ' || s)::text; end if;
  s := public.dryrun_value(format($q$select count(*)::text from public.exercises where id in (%L, %L)$q$, ex1, ex2));
  if s <> '2' then f := f || ('client exercises ' || s)::text; end if;
  s := public.dryrun_value(format($q$select count(*)::text from public.client_routine_blocks where routine_id = %L$q$, tpl));
  if s <> '0' then f := f || 'client sees template'::text; end if;
  f := f || public.dryrun_check('client writes', format($q$select public.routine_block_create(%L, 'Día 1', 'X')$q$, r), '%NOT_ALLOWED%');
  f := f || public.dryrun_check('client inserts', format($q$insert into public.client_routine_blocks (routine_id) values (%L)$q$, r), '%permission denied%');

  execute 'reset role';
  -- deleting a library exercise in use is refused
  f := f || public.dryrun_check('exercise restrict', format($q$delete from public.exercises where id = %L$q$, ex1), '%foreign key%');

  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
  f := f || public.dryrun_check('anon blocks', $q$select 1 from public.client_routine_blocks$q$, '%permission denied%');
  f := f || public.dryrun_check('anon rpc', format($q$select public.routine_blocks_copy(%L, %L)$q$, tpl, k), '%permission denied%');
  execute 'reset role';

  f := array_remove(f, null);
  if cardinality(f) = 0 then raise exception 'DRYRUN_OK: todas las pruebas de la 0036 pasaron'; end if;
  raise exception 'DRYRUN_FALLAS (%): %', cardinality(f), array_to_string(f, ' | ');
end $t$;

$tests$;
  exception when others then resultado := sqlerrm;
  end;
  raise exception '%', coalesce(resultado, 'DRYRUN_ABORT: sin resultado');
end
$dry$;
