import { MUSCLES, type Exercise, type Muscle } from "./library";

/**
 * Weekly volume per muscle, the rule of ticofit's routine Excel ("DÓSIS"):
 * the sets of every exercise are added up by its MAIN muscle over the whole
 * routine (one week), and each muscle is rated
 *   ≤ 5 sets  → subóptimo (falta trabajo)
 *   6 – 20    → óptimo
 *   ≥ 21      → excesivo
 * Only the Excel's muscles are rated. Unlike the Excel, Pantorrilla is counted
 * (it was listed but never totalled) and Glúteos counts every row.
 */
export const VOLUME_RULE = { suboptimalMax: 5, optimalMax: 20 } as const;

export const VOLUME_MUSCLES: { muscle: Muscle; label: string }[] = [
  { muscle: "pecho", label: "Pectoral" },
  { muscle: "hombros", label: "Deltoides" },
  { muscle: "triceps", label: "Tríceps" },
  { muscle: "espalda", label: "Dorsal" },
  { muscle: "trapecios", label: "Trapecios" },
  { muscle: "biceps", label: "Bíceps" },
  { muscle: "gluteos", label: "Glúteos" },
  { muscle: "aductores", label: "Aductores" },
  { muscle: "cuadriceps", label: "Cuádriceps" },
  { muscle: "isquiotibiales", label: "Isquiotibial" },
  { muscle: "pantorrillas", label: "Pantorrilla" },
];

export type VolumeState = "sub" | "ok" | "excess";

export function volumeState(sets: number): VolumeState {
  if (sets <= VOLUME_RULE.suboptimalMax) return "sub";
  if (sets <= VOLUME_RULE.optimalMax) return "ok";
  return "excess";
}

export type VolumeRow = { muscle: Muscle; label: string; sets: number; state: VolumeState };

/**
 * `entries`: one per exercise in the routine, with its sets (null = not set).
 * `missingSets` counts exercises with a rated main muscle but no sets yet, so
 * the screen can say the result is incomplete.
 */
export function weeklyVolume(entries: { exercise: Pick<Exercise, "muscle_groups"> | undefined; sets: number | null }[]) {
  const totals = new Map<Muscle, number>();
  let missingSets = 0;
  const rated = new Set(VOLUME_MUSCLES.map((m) => m.muscle));
  for (const e of entries) {
    const main = e.exercise?.muscle_groups[0];
    if (!main || !rated.has(main)) continue;
    if (!e.sets) {
      missingSets++;
      continue;
    }
    totals.set(main, (totals.get(main) ?? 0) + e.sets);
  }
  const rows: VolumeRow[] = VOLUME_MUSCLES.map(({ muscle, label }) => {
    const sets = totals.get(muscle) ?? 0;
    return { muscle, label, sets, state: volumeState(sets) };
  });
  return { rows, missingSets };
}

export const muscleLabel = (m: Muscle) => MUSCLES[m];
