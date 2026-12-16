// Imports the exercises-dataset library (https://github.com/hasaneyldrm/exercises-dataset,
// MIT for the data and instructions; see THIRD_PARTY_NOTICES.md) into public.exercises
// as shared system exercises, tagged with this app's muscle and equipment vocabulary
// and the dataset's Spanish instructions.
//
// Only the text is imported. The dataset's images and GIFs belong to Gym visual and are
// NOT licensed to us: never import them. Coaches attach their own video per exercise.
//
//   node scripts/import-exercises.mjs           → dry run: counts and a sample, writes nothing
//   node scripts/import-exercises.mjs --apply   → inserts the exercises not imported yet
//   node scripts/import-exercises.mjs --remove  → deletes every imported exercise not used in a routine
//
// Idempotent: rows are keyed by slug "exds-<dataset id>". Needs SUPABASE_SERVICE_ROLE_KEY
// in .env.local (the service role writes system rows, which RLS keeps read-only).
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

// Pinned so a later change upstream can't alter what we import.
const COMMIT = "7455efae41b330c265e7cd4b78dfa848e7ce5ebd";
const URL_DATA = `https://raw.githubusercontent.com/hasaneyldrm/exercises-dataset/${COMMIT}/data/exercises.json`;
const SLUG_PREFIX = "exds-";

const env = Object.fromEntries(
  readFileSync(new URL("../.env.local", import.meta.url), "utf8")
    .split("\n")
    .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^"|"$/g, "")]),
);
const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

// Dataset muscle names → the app's muscle groups (src/lib/routines/library.ts MUSCLES).
const MUSCLE = {
  abs: "core", abdominals: "core", "lower abs": "core", core: "core", obliques: "core",
  "serratus anterior": "core", "hip flexors": "core",
  pectorals: "pecho", chest: "pecho", "upper chest": "pecho",
  biceps: "biceps", brachialis: "biceps",
  triceps: "triceps",
  delts: "hombros", deltoids: "hombros", "rear deltoids": "hombros", shoulders: "hombros",
  "rotator cuff": "hombros", "levator scapulae": "hombros",
  "upper back": "espalda", lats: "espalda", "latissimus dorsi": "espalda", back: "espalda",
  "lower back": "espalda", spine: "espalda", rhomboids: "espalda", traps: "espalda", trapezius: "espalda",
  glutes: "gluteos",
  quads: "cuadriceps", quadriceps: "cuadriceps",
  hamstrings: "isquiotibiales",
  calves: "pantorrillas", soleus: "pantorrillas",
  forearms: "antebrazos", wrists: "antebrazos", "wrist flexors": "antebrazos", "wrist extensors": "antebrazos",
  "grip muscles": "antebrazos", hands: "antebrazos",
  adductors: "aductores", "inner thighs": "aductores", groin: "aductores",
  abductors: "abductores",
  "cardiovascular system": "cuerpo_completo",
};

const EQUIPMENT = {
  "body weight": "peso_corporal", weighted: "peso_corporal", assisted: "maquina",
  dumbbell: "mancuerna",
  barbell: "barra", "ez barbell": "barra", "olympic barbell": "barra", "trap bar": "barra",
  cable: "polea", rope: "polea",
  "leverage machine": "maquina", "sled machine": "maquina", "smith machine": "smith",
  "skierg machine": "maquina", "elliptical machine": "maquina", "stepmill machine": "maquina",
  "stationary bike": "maquina", "upper body ergometer": "maquina",
  band: "banda", "resistance band": "banda",
  kettlebell: "kettlebell",
};

const CATEGORY = {
  "upper arms": "Brazos", "lower arms": "Brazos", "upper legs": "Piernas", "lower legs": "Piernas",
  back: "Espalda", waist: "Core", chest: "Pecho", shoulders: "Hombros", cardio: "Cardio", neck: "Cuello",
};

const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function toRow(x) {
  const groups = [];
  for (const m of [x.target, ...(x.secondary_muscles ?? []).slice(0, 2)]) {
    const g = MUSCLE[m];
    if (g && !groups.includes(g)) groups.push(g);
  }
  const instructions = (x.instructions?.es ?? "").trim().slice(0, 3000) || null;
  return {
    coach_id: null,
    source: "system",
    slug: `${SLUG_PREFIX}${x.id}`,
    name: capitalize(x.name.trim()).slice(0, 120),
    category: CATEGORY[x.body_part] ?? null,
    youtube_url: null,
    is_explainer: false,
    muscle_groups: groups,
    equipment: EQUIPMENT[x.equipment] ?? "otro",
    level: null,
    instructions,
  };
}

async function existingSlugs() {
  const slugs = new Set();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin
      .from("exercises")
      .select("slug")
      .like("slug", `${SLUG_PREFIX}%`)
      .range(from, from + 999);
    if (error) throw new Error(`read slugs: ${error.message}`);
    data.forEach((r) => slugs.add(r.slug));
    if (data.length < 1000) return slugs;
  }
}

async function main() {
  const mode = process.argv[2] ?? "--dry-run";

  if (mode === "--remove") {
    const { data: used, error: usedErr } = await admin.from("client_routine_items").select("exercise_id");
    if (usedErr) throw new Error(usedErr.message);
    // Exercises pinned to blocks (0036) are kept too: their FK refuses the delete.
    const { data: pinned, error: pinnedErr } = await admin.from("client_routine_block_videos").select("exercise_id");
    if (pinnedErr) throw new Error(pinnedErr.message);
    const keep = new Set([...used, ...pinned].map((u) => u.exercise_id));
    const { data: rows, error } = await admin.from("exercises").select("id").like("slug", `${SLUG_PREFIX}%`);
    if (error) throw new Error(error.message);
    const ids = rows.map((r) => r.id).filter((id) => !keep.has(id));
    for (let i = 0; i < ids.length; i += 200) {
      const { error: delErr } = await admin.from("exercises").delete().in("id", ids.slice(i, i + 200));
      if (delErr) throw new Error(delErr.message);
    }
    console.log(`Removed ${ids.length}; kept ${rows.length - ids.length} used in routines.`);
    return;
  }

  const res = await fetch(URL_DATA);
  if (!res.ok) throw new Error(`download: HTTP ${res.status}`);
  const data = await res.json();
  const rows = data.map(toRow);
  const have = await existingSlugs();
  const fresh = rows.filter((r) => !have.has(r.slug));
  const untagged = rows.filter((r) => !r.muscle_groups.length).length;

  console.log(`Dataset: ${rows.length} · already imported: ${have.size} · to insert: ${fresh.length} · without muscle tag: ${untagged}`);
  if (mode !== "--apply") {
    console.log(JSON.stringify(fresh.slice(0, 3), null, 2));
    console.log("Dry run. Re-run with --apply to insert.");
    return;
  }
  for (let i = 0; i < fresh.length; i += 200) {
    const { error } = await admin.from("exercises").insert(fresh.slice(i, i + 200));
    if (error) throw new Error(`insert ${i}: ${error.message}`);
    console.log(`Inserted ${Math.min(i + 200, fresh.length)} / ${fresh.length}`);
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
