"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { activeSedeIds, staffForAction } from "@/lib/staff/context";
import { createClient } from "@/lib/supabase/server";

/**
 * Routines by blocks (migration 0036). Every write goes through a
 * security-definer function that checks the PIN session and routines.write;
 * these actions only translate errors and refresh the pages.
 */
export type BlockResult = { ok: true; id?: string } | { ok: false; error: string };

const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function blockError(message: string | undefined): string {
  if (message?.includes("NAME_REQUIRED")) return "Poné un nombre de 2 a 80 letras.";
  if (message?.includes("DAY_REQUIRED")) return "El día necesita un nombre.";
  if (message?.includes("VIDEO_ALREADY_THERE")) return "Ese ejercicio ya está en el bloque.";
  if (message?.includes("SETS_OUT_OF_RANGE")) return "Las series van de 1 a 30.";
  if (message?.includes("REPS_TOO_LONG")) return "Las repeticiones van en 20 caracteres o menos.";
  if (message?.includes("EXERCISE_NOT_AVAILABLE")) return "Ese ejercicio ya no está en la biblioteca.";
  if (message?.includes("NOT_ALLOWED")) return "Tu rol no permite hacer esto.";
  return "No se pudo guardar. Intentá de nuevo.";
}

function refresh() {
  revalidatePath("/escritorio", "layout");
  revalidatePath("/portal/rutina");
}

async function rpc(fn: string, args: Record<string, unknown>): Promise<BlockResult> {
  const auth = await staffForAction("routines.write");
  if (!auth.staff) return { ok: false, error: auth.error };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(fn, args);
  if (error) return { ok: false, error: blockError(error.message) };
  refresh();
  return { ok: true, id: typeof data === "string" ? data : undefined };
}

// --- Starting a routine ------------------------------------------------------------------------

/** The client file's "Nueva rutina": always a blank routine by blocks. */
export async function startClientRoutineAction(clientId: string) {
  const auth = await staffForAction("routines.write");
  const base = `/escritorio/clientes/${clientId}`;
  if (!auth.staff || !UUID_RE.test(clientId)) redirect(`${base}?tab=rutina`);
  const supabase = await createClient();
  const { data: client } = await supabase.from("clients").select("full_name").eq("id", clientId).maybeSingle();
  const { data: id, error } = await supabase.rpc("routine_blocks_create", {
    p_data: { client_id: clientId, name: `Rutina de ${client?.full_name?.split(" ")[0] ?? "cliente"}` },
  });
  if (error || !id) redirect(`${base}?tab=rutina&error=crear`);
  refresh();
  redirect(`${base}/rutina/${id}`);
}

/**
 * Plantillas → "Asignar a un cliente": the template is copied to the client and
 * becomes their current routine (one active routine per client); the previous one
 * moves to the history. Lands on the copy, ready to adjust.
 */
export async function assignTemplateAction(templateId: string, clientId: string) {
  const auth = await staffForAction("routines.write");
  const back = `/escritorio/ejercicios/plantillas/${templateId}`;
  if (!auth.staff || !UUID_RE.test(templateId) || !UUID_RE.test(clientId)) redirect(back);
  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("routine_blocks_copy", { p_source_id: templateId, p_client_id: clientId });
  if (error || !id) redirect(`${back}/asignar/${clientId}?error=1`);
  refresh();
  redirect(`/escritorio/clientes/${clientId}/rutina/${id}`);
}

/** "Nueva plantilla": a named, empty block template. */
export async function createBlockTemplateAction(form: FormData): Promise<BlockResult> {
  const auth = await staffForAction("routines.write");
  if (!auth.staff) return { ok: false, error: auth.error };
  const [sedeId] = await activeSedeIds(auth.staff);
  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("routine_blocks_create", {
    p_data: { sede_id: sedeId, name: String(form.get("name") ?? "") },
  });
  if (error || !id) return { ok: false, error: blockError(error?.message) };
  refresh();
  redirect(`/escritorio/ejercicios/plantillas/${id}`);
}

// --- Routine and blocks ------------------------------------------------------------------------

export async function saveBlockRoutineMetaAction(
  routineId: string,
  data: { name: string; notes: string; valid_weeks?: number },
): Promise<BlockResult> {
  return rpc("routine_blocks_meta", { p_routine_id: routineId, p_data: data });
}

export async function createBlockAction(routineId: string, dayLabel: string, name: string): Promise<BlockResult> {
  return rpc("routine_block_create", { p_routine_id: routineId, p_day_label: dayLabel, p_name: name });
}

export async function renameBlockAction(blockId: string, name: string): Promise<BlockResult> {
  return rpc("routine_block_update", { p_block_id: blockId, p_data: { name } });
}

export async function updateBlockTextAction(blockId: string, freeText: string): Promise<BlockResult> {
  return rpc("routine_block_update", { p_block_id: blockId, p_data: { free_text: freeText } });
}

export async function deleteBlockAction(blockId: string): Promise<BlockResult> {
  return rpc("routine_block_delete", { p_block_id: blockId });
}

export async function reorderBlocksAction(routineId: string, dayLabel: string, ids: string[]): Promise<BlockResult> {
  return rpc("routine_blocks_reorder", { p_routine_id: routineId, p_day_label: dayLabel, p_ids: ids });
}

export async function renameDayAction(routineId: string, oldLabel: string, newLabel: string): Promise<BlockResult> {
  return rpc("routine_day_rename", { p_routine_id: routineId, p_old: oldLabel, p_new: newLabel });
}

export async function attachVideoAction(blockId: string, exerciseId: string): Promise<BlockResult> {
  return rpc("routine_block_video_add", { p_block_id: blockId, p_exercise_id: exerciseId });
}

export async function detachVideoAction(videoId: string): Promise<BlockResult> {
  return rpc("routine_block_video_remove", { p_video_id: videoId });
}

export async function setVideoSetsAction(videoId: string, sets: number | null): Promise<BlockResult> {
  return rpc("routine_block_video_sets", { p_video_id: videoId, p_sets: sets });
}

export async function setVideoRepsAction(videoId: string, reps: string | null): Promise<BlockResult> {
  return rpc("routine_block_video_reps", { p_video_id: videoId, p_reps: reps });
}
