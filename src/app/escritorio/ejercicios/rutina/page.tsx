import Link from "next/link";

import { DeskPageHeader } from "@/components/desk/page-header";
import { loadRoster } from "@/lib/clients/roster";
import { activeSedeIds, requireStaff } from "@/lib/staff/context";
import { createClient } from "@/lib/supabase/server";
import { ClientList } from "../../clientes/client-list";

export const dynamic = "force-dynamic";

/** Pick a client, land on a new routine for them (the routine lives in their file). */
export default async function RutinaParaClientePage() {
  const staff = await requireStaff("routines.write");
  const supabase = await createClient();
  const [rows, { data: sedes }] = await Promise.all([
    loadRoster(supabase, await activeSedeIds(staff)),
    supabase.from("sedes").select("id, name"),
  ]);

  return (
    <>
      <Link href="/escritorio/ejercicios" className="mb-3 inline-block text-sm text-muted hover:text-ink">
        ← Ejercicios y rutinas
      </Link>
      <DeskPageHeader title="Rutina para un cliente" />
      {rows ? (
        <ClientList rows={rows} sedes={Object.fromEntries((sedes ?? []).map((s) => [s.id, s.name as string]))} hrefSuffix="?tab=rutina" />
      ) : (
        <p role="alert" className="font-semibold text-[var(--danger)]">
          No se pudieron cargar los clientes. Recargá la página.
        </p>
      )}
    </>
  );
}
