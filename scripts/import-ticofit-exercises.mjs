// Imports ticofit's own exercise table (the "TABLA DE EJERCICIOS" sheet of
// "Formato Rutinas TicoFit 2026.xlsx", saved in scripts/data/ticofit-ejercicios-2026.json)
// into public.exercises as gym exercises (source 'staff'), so coaches can edit them and
// attach their own video. Each one carries its Excel muscle group as the main muscle,
// which the weekly-volume check uses.
//
// No duplicates: an exercise is skipped when the library already has one with the
// same name (accents and case ignored), or when it is listed in SAME_AS below as the
// same movement under another name (those keep the existing row and its video).
//
//   node scripts/import-ticofit-exercises.mjs           → dry run: counts and the skips
//   node scripts/import-ticofit-exercises.mjs --apply   → inserts the new ones
//
// Also: --retag-traps moves the imported dataset exercises whose target is the
// trapezius (exds-*) to the new 'trapecios' muscle (migration 0037).
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const env = Object.fromEntries(
  readFileSync(new URL("../.env.local", import.meta.url), "utf8")
    .split("\n")
    .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^"|"$/g, "")]),
);
const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const DATA = JSON.parse(readFileSync(new URL("./data/ticofit-ejercicios-2026.json", import.meta.url), "utf8"));

/** Excel name → the library exercise that is the same movement (kept, with its video). */
const SAME_AS = {
  "Press banco plano barra": "Bench press (Barra)",
  "Press banco plano mancuerna": "Bench Press (Mancuerna)",
  "Press banco inclinado barra": "Incline Bench Press (barra)",
  "Press banco inclinado mancuerna": "Incline Bench Press (mancuerna)",
  "Jalón vertical prono (abierto) máquina": "Jalon al pecho (abierto)",
  "Jalón vertical neutro (abierto) máquina": "Jalon al pecho (neutro)",
  "Peso muerto rumano barra": "Peso Muerto Rumano",
  'Sentadilla máquina "Smith"': "Sentadilla Smith",
  "Sentadilla barra alta": "Sentadilla (Barra)",
  "Sentadilla goblet (KTB)": "Goblet Squat",
  "Aductor en máquina": "Aductores Maquina",
  "Abducción cadera máquina": "Abductores en maquina",
  'Desplante estático máquina "Smith"': "Desplantes Smith",
  "Desplante estático mancuerna": "Dumbbell Static Lunges (desplantes estatico)",
  "Remo mancuerna unilateral": "Single Arm Dumbbell Row",
  "Aperturas máquina": "Pec Deck",
  "Fondos en banca": "Dip (Bench)",
  "Puente a 1 pierna": "Single Leg Glute Bridge",
};

const norm = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

async function libraryNames() {
  const names = new Set();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin.from("exercises").select("name").in("source", ["system", "staff"]).range(from, from + 999);
    if (error) throw new Error(`read library: ${error.message}`);
    data.forEach((r) => names.add(norm(r.name)));
    if (data.length < 1000) return names;
  }
}

async function retagTraps() {
  const res = await fetch(
    "https://raw.githubusercontent.com/hasaneyldrm/exercises-dataset/7455efae41b330c265e7cd4b78dfa848e7ce5ebd/data/exercises.json",
  );
  const data = await res.json();
  const slugs = data.filter((x) => x.target === "traps").map((x) => `exds-${x.id}`);
  const { data: rows, error } = await admin.from("exercises").select("id, muscle_groups").in("slug", slugs);
  if (error) throw new Error(error.message);
  for (const r of rows) {
    const groups = ["trapecios", ...r.muscle_groups.filter((m) => m !== "trapecios" && m !== "espalda")];
    const { error: e } = await admin.from("exercises").update({ muscle_groups: groups }).eq("id", r.id);
    if (e) throw new Error(e.message);
  }
  console.log(`Retagged ${rows.length} trapezius exercises.`);
}

async function main() {
  const mode = process.argv[2] ?? "--dry-run";
  if (mode === "--retag-traps") return retagTraps();

  const have = await libraryNames();
  const fresh = [];
  const skipped = [];
  for (const x of DATA) {
    if (SAME_AS[x.name]) skipped.push(`${x.name} = ${SAME_AS[x.name]}`);
    else if (have.has(norm(x.name))) skipped.push(`${x.name} (ya está)`);
    else fresh.push(x);
  }
  console.log(`Excel: ${DATA.length} · ya en la biblioteca: ${skipped.length} · nuevos: ${fresh.length}`);
  if (mode !== "--apply") {
    skipped.forEach((s) => console.log(`  skip: ${s}`));
    console.log("Dry run. Re-run with --apply to insert.");
    return;
  }
  const rows = fresh.map((x) => ({
    coach_id: null,
    source: "staff",
    slug: null,
    name: x.name.slice(0, 120),
    category: x.grupo,
    youtube_url: null,
    is_explainer: false,
    muscle_groups: [x.muscle],
    equipment: x.equipment,
    level: null,
    instructions: null,
  }));
  for (let i = 0; i < rows.length; i += 200) {
    const { error } = await admin.from("exercises").insert(rows.slice(i, i + 200));
    if (error) throw new Error(`insert ${i}: ${error.message}`);
    console.log(`Inserted ${Math.min(i + 200, rows.length)} / ${rows.length}`);
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
