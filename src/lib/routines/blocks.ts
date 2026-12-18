import type { createClient } from "@/lib/supabase/server";
import { BUILDER_COLUMNS, type Exercise } from "./library";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/**
 * Routines by blocks (migration 0036). A day is just a `day_label`; each block
 * has a name (may be empty), one free text and library exercises pinned to it
 * so their video shows as a chip.
 */
export type Block = {
  id: string;
  day_label: string;
  name: string;
  position: number;
  free_text: string | null;
};

export type BlockVideo = {
  id: string;
  block_id: string;
  position: number;
  /** Optional sets (0037): what the weekly-volume check counts. */
  sets: number | null;
  /** Optional reps (0039): free short text, "10", "8-12", "30 s". */
  reps: string | null;
  exercise: Exercise;
};

/** Seeds for the block-name autocomplete, merged with the names already used. */
export const BLOCK_NAME_SEEDS = ["Principal", "Calentamiento", "Pre-entreno", "AMRAP", "EMOM", "Enfriamiento", "Movilidad"];

/** Days in natural order ("Día 2" before "Día 10"). */
export function sortDayLabels(labels: string[]): string[] {
  return [...labels].sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
}

/** Next default label: "Día N" past the highest number already used. */
export function nextDayLabel(labels: string[]): string {
  let max = 0;
  for (const label of labels) {
    const match = label.match(/(\d+)/);
    if (match) max = Math.max(max, parseInt(match[1], 10));
  }
  return `Día ${max + 1}`;
}

/** Blocks grouped by day, each with its videos, everything in order. */
export function groupBlocks(blocks: Block[], videos: BlockVideo[]) {
  const byBlock = new Map<string, BlockVideo[]>();
  for (const v of videos) byBlock.set(v.block_id, [...(byBlock.get(v.block_id) ?? []), v]);
  for (const list of byBlock.values()) list.sort((a, b) => a.position - b.position);
  const byDay = new Map<string, Block[]>();
  for (const b of blocks) byDay.set(b.day_label, [...(byDay.get(b.day_label) ?? []), b]);
  return sortDayLabels([...byDay.keys()]).map((label) => ({
    label,
    blocks: byDay
      .get(label)!
      .sort((a, b) => a.position - b.position)
      .map((block) => ({ block, videos: byBlock.get(block.id) ?? [] })),
  }));
}

/** A routine's blocks and their videos (RLS decides who reads them). */
export async function loadBlocks(supabase: Supabase, routineId: string): Promise<{ blocks: Block[]; videos: BlockVideo[] }> {
  const { data: blocks } = await supabase
    .from("client_routine_blocks")
    .select("id, day_label, name, position, free_text")
    .eq("routine_id", routineId);
  const list = (blocks ?? []) as Block[];
  if (!list.length) return { blocks: [], videos: [] };
  const { data: videos } = await supabase
    .from("client_routine_block_videos")
    .select(`id, block_id, position, sets, reps, exercise:exercises(${BUILDER_COLUMNS})`)
    .in(
      "block_id",
      list.map((b) => b.id),
    );
  return {
    blocks: list,
    videos: ((videos ?? []) as unknown as BlockVideo[]).filter((v) => v.exercise),
  };
}

/** Block names used at these sedes before, plus the seeds, for the autocomplete. */
export async function blockNameSuggestions(supabase: Supabase): Promise<string[]> {
  const { data } = await supabase.from("client_routine_blocks").select("name").neq("name", "").limit(2000);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const name of [...((data ?? []) as { name: string }[]).map((r) => r.name), ...BLOCK_NAME_SEEDS]) {
    const key = name.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(name.trim());
  }
  return out.sort((a, b) => a.localeCompare(b, "es"));
}

/** "4 × 10", "4 series", "10 reps" or "" — what the client reads next to an exercise. */
export function dose(v: Pick<BlockVideo, "sets" | "reps">): string {
  if (v.sets && v.reps) return `${v.sets} × ${v.reps}`;
  if (v.sets) return `${v.sets} ${v.sets === 1 ? "serie" : "series"}`;
  if (v.reps) return `${v.reps} reps`;
  return "";
}
