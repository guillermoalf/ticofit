import { createClient } from "@/lib/supabase/server";
import { BUILDER_COLUMNS, EXERCISE_COLUMNS, ROUTINE_SELECT, normalizeRoutine, type Exercise, type Routine } from "./library";

type Supabase = Awaited<ReturnType<typeof createClient>>;

const PAGE = 1000; // PostgREST's default row cap

/**
 * The whole shared library (system + gym exercises), in pages: it holds more
 * rows than one request returns. `null` when a page fails to load.
 */
export async function loadLibrary(
  supabase: Supabase,
  { columns = EXERCISE_COLUMNS, activeOnly = false }: { columns?: string; activeOnly?: boolean } = {},
): Promise<Exercise[] | null> {
  const rows: Exercise[] = [];
  for (let from = 0; ; from += PAGE) {
    let q = supabase.from("exercises").select(columns).in("source", ["system", "staff"]);
    if (activeOnly) q = q.eq("archived", false);
    const { data, error } = await q.order("name").order("id").range(from, from + PAGE - 1);
    if (error) return null;
    rows.push(...(data as unknown as Exercise[]));
    if (data.length < PAGE) return rows;
  }
}

/** Library and favorites for the routine builder (archived exercises left out). */
export async function builderLibrary(supabase: Supabase, staffId: string) {
  const [exercises, { data: favs }] = await Promise.all([
    // The picker shows names and tags only: no instructions over the wire.
    loadLibrary(supabase, { columns: BUILDER_COLUMNS, activeOnly: true }),
    supabase.from("staff_exercise_favorites").select("exercise_id").eq("staff_id", staffId),
  ]);
  return {
    exercises: exercises ?? [],
    favoriteIds: (favs ?? []).map((f) => f.exercise_id as string),
  };
}

export async function loadRoutine(supabase: Supabase, id: string): Promise<Routine | null> {
  const { data } = await supabase.from("client_routines").select(ROUTINE_SELECT).eq("id", id).maybeSingle();
  return data ? normalizeRoutine(data as never) : null;
}

/** Exercises used by a routine, by id (readable by staff and by the routine's client). */
export async function routineExercises(supabase: Supabase, routine: Routine): Promise<Map<string, Exercise>> {
  const ids = [...new Set(routine.days.flatMap((d) => d.items.map((i) => i.exercise_id)))];
  if (!ids.length) return new Map();
  const { data } = await supabase.from("exercises").select(EXERCISE_COLUMNS).in("id", ids);
  return new Map(((data ?? []) as unknown as Exercise[]).map((e) => [e.id, e]));
}
