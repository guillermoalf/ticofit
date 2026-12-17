import Link from "next/link";

import { DeskPageHeader } from "@/components/desk/page-header";
import { activeSedeIds, requireStaff } from "@/lib/staff/context";
import { createClient } from "@/lib/supabase/server";
import { BlockTemplateForm } from "./block-template-form";

export const dynamic = "force-dynamic";

/** A new template is always by blocks: name it, then build its days and blocks. */
export default async function NuevaPlantillaPage() {
  const staff = await requireStaff("routines.write");
  const supabase = await createClient();
  const [sedeId] = await activeSedeIds(staff);
  const { data: sede } = await supabase.from("sedes").select("name").eq("id", sedeId).maybeSingle();
  return (
    <>
      <Link href="/escritorio/ejercicios?vista=plantillas" className="mb-3 inline-block text-sm text-muted hover:text-ink">
        ← Plantillas
      </Link>
      <DeskPageHeader title="Nueva plantilla" description={`Para el personal de ${sede?.name ?? "esta sede"}.`} />
      <BlockTemplateForm />
    </>
  );
}
