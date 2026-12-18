import Link from "next/link";
import { notFound } from "next/navigation";

import { DeskPageHeader } from "@/components/desk/page-header";
import { BlockRoutineEditor } from "@/components/routines/block-routine-editor";
import { blockNameSuggestions, loadBlocks } from "@/lib/routines/blocks";
import { builderLibrary, loadRoutine } from "@/lib/routines/server";
import { requireStaff } from "@/lib/staff/context";
import { createClient } from "@/lib/supabase/server";
import { DeleteTemplateButton } from "./delete-button";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export default async function PlantillaPage({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff("routines.write");
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const supabase = await createClient();
  const template = await loadRoutine(supabase, id);
  if (!template || template.client_id !== null) notFound();
  const library = await builderLibrary(supabase, staff.id);
  const back = "/escritorio/ejercicios?vista=plantillas";
  return (
    <>
      <Link href={back} className="mb-3 inline-block text-sm text-muted hover:text-ink">
        ← Plantillas
      </Link>
      <DeskPageHeader
        title={template.name}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/escritorio/ejercicios/plantillas/${id}/asignar`}
              className="rounded-full bg-verde-profundo px-5 py-2 text-sm font-semibold text-crema-claro"
            >
              Asignar a un cliente
            </Link>
            <DeleteTemplateButton id={id} name={template.name} />
          </div>
        }
      />
        <BlockRoutineEditor
          routineId={id}
          forClient={false}
          initial={{ name: template.name, notes: template.notes ?? "", valid_weeks: 4 }}
          {...(await loadBlocks(supabase, id))}
          suggestions={await blockNameSuggestions(supabase)}
          {...library}
          doneHref={back}
        />
    </>
  );
}
