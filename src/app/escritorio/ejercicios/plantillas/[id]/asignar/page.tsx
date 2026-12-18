import Link from "next/link";
import { notFound } from "next/navigation";

import { DeskPageHeader } from "@/components/desk/page-header";
import { loadRoster } from "@/lib/clients/roster";
import { activeSedeIds, requireStaff } from "@/lib/staff/context";
import { createClient } from "@/lib/supabase/server";
import { ClientList } from "../../../../clientes/client-list";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Step 1 of assigning a template: pick the client. */
export default async function AsignarPlantillaPage({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff("routines.write");
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const supabase = await createClient();
  const { data: template } = await supabase.from("client_routines").select("name").eq("id", id).is("client_id", null).maybeSingle();
  if (!template) notFound();
  const [rows, { data: sedes }] = await Promise.all([
    loadRoster(supabase, await activeSedeIds(staff)),
    supabase.from("sedes").select("id, name"),
  ]);

  return (
    <>
      <Link href={`/escritorio/ejercicios/plantillas/${id}`} className="mb-3 inline-block text-sm text-muted hover:text-ink">
        ← {template.name}
      </Link>
      <DeskPageHeader title="Asignar a un cliente" />
      {rows ? (
        <ClientList
          rows={rows}
          sedes={Object.fromEntries((sedes ?? []).map((s) => [s.id, s.name as string]))}
          hrefBase={`/escritorio/ejercicios/plantillas/${id}/asignar/`}
        />
      ) : (
        <p role="alert" className="font-semibold text-[var(--danger)]">
          No se pudieron cargar los clientes. Recargá la página.
        </p>
      )}
    </>
  );
}
