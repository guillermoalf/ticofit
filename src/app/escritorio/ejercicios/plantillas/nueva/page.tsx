import Link from "next/link";

import { DeskPageHeader } from "@/components/desk/page-header";
import { RoutineBuilder } from "@/components/routines/routine-builder";
import { cn } from "@/lib/utils";
import { BlockTemplateForm } from "./block-template-form";
import { builderLibrary } from "@/lib/routines/server";
import { activeSedeIds, requireStaff } from "@/lib/staff/context";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function NuevaPlantillaPage({ searchParams }: { searchParams: Promise<{ estructura?: string }> }) {
  const bloques = (await searchParams).estructura === "bloques";
  const staff = await requireStaff("routines.write");
  const supabase = await createClient();
  const [sedeId] = await activeSedeIds(staff);
  const [library, { data: sede }] = await Promise.all([
    builderLibrary(supabase, staff.id),
    supabase.from("sedes").select("name").eq("id", sedeId).maybeSingle(),
  ]);
  return (
    <>
      <Link href="/escritorio/ejercicios?vista=plantillas" className="mb-3 inline-block text-sm text-muted hover:text-ink">
        ← Plantillas
      </Link>
      <DeskPageHeader title="Nueva plantilla" description={`Para el personal de ${sede?.name ?? "esta sede"}.`} />
      <StructureTabs bloques={bloques} base="/escritorio/ejercicios/plantillas/nueva" />
      {bloques ? (
        <BlockTemplateForm />
      ) : (
      <RoutineBuilder
        mode="template"
        routineId={null}
        sedeId={sedeId}
        initial={{ name: "", notes: "", valid_from: "", valid_weeks: 4, days: [] }}
        {...library}
        doneHref="/escritorio/ejercicios?vista=plantillas"
      />
      )}
    </>
  );
}

/** "Por ejercicios" (series y repeticiones por ejercicio) or "Por bloques" (texto libre con videos). */
function StructureTabs({ bloques, base }: { bloques: boolean; base: string }) {
  const tab = "inline-flex min-h-11 items-center rounded-full border px-5 text-sm font-semibold";
  return (
    <nav aria-label="Estructura" className="mb-6 flex flex-wrap items-center gap-2">
      <Link href={base} aria-current={!bloques ? "page" : undefined} className={cn(tab, !bloques ? "border-verde-profundo bg-verde-profundo text-crema-claro" : "border-border-strong hover:bg-surface-hover")}>
        Por ejercicios
      </Link>
      <Link
        href={`${base}?estructura=bloques`}
        aria-current={bloques ? "page" : undefined}
        className={cn(tab, bloques ? "border-verde-profundo bg-verde-profundo text-crema-claro" : "border-border-strong hover:bg-surface-hover")}
      >
        Por bloques
      </Link>
      <span className="text-sm text-muted">
        {bloques ? "Cada día en bloques de texto libre, con videos de la biblioteca." : "Cada día con ejercicios, series y repeticiones."}
      </span>
    </nav>
  );
}
