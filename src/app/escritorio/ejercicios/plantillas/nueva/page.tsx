import Link from "next/link";

import { DeskPageHeader } from "@/components/desk/page-header";
import { requireStaff } from "@/lib/staff/context";
import { BlockTemplateForm } from "./block-template-form";

export const dynamic = "force-dynamic";

/** A new template is always by blocks: name it, then build its days and blocks. */
export default async function NuevaPlantillaPage() {
  await requireStaff("routines.write");
  return (
    <>
      <Link href="/escritorio/ejercicios?vista=plantillas" className="mb-3 inline-block text-sm text-muted hover:text-ink">
        ← Plantillas
      </Link>
      <DeskPageHeader title="Nueva plantilla" />
      <BlockTemplateForm />
    </>
  );
}
