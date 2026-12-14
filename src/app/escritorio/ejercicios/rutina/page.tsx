import Link from "next/link";

import { DeskPageHeader } from "@/components/desk/page-header";
import { activeSedeIds, requireStaff } from "@/lib/staff/context";
import { createClient } from "@/lib/supabase/server";
import { ClientList, type ClientRow } from "../../clientes/client-list";

export const dynamic = "force-dynamic";

const PAGE = 1000; // PostgREST's default row cap

/** Pick a client, land on a new routine for them (the routine lives in their file). */
export default async function RutinaParaClientePage() {
  const staff = await requireStaff("routines.write");
  const supabase = await createClient();
  const sedeIds = await activeSedeIds(staff);

  const rows: ClientRow[] = [];
  let failed = false;
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("clients")
      .select("id, full_name, sede_id, phone, national_id, email, user_id")
      .in("sede_id", sedeIds)
      .order("full_name")
      .order("id")
      .range(from, from + PAGE - 1);
    failed = Boolean(error);
    if (error) break;
    rows.push(...(data as ClientRow[]));
    if (data.length < PAGE) break;
  }
  const { data: sedes } = await supabase.from("sedes").select("id, name");

  return (
    <>
      <Link href="/escritorio/ejercicios" className="mb-3 inline-block text-sm text-muted hover:text-ink">
        ← Ejercicios y rutinas
      </Link>
      <DeskPageHeader
        title="Rutina para un cliente"
        description="Elegí a quién. La rutina se arma con la biblioteca y queda en su expediente, en la pestaña Rutina."
      />
      {failed ? (
        <p role="alert" className="font-semibold text-[var(--danger)]">
          No se pudieron cargar los clientes. Recargá la página.
        </p>
      ) : (
        <ClientList
          rows={rows}
          sedes={Object.fromEntries((sedes ?? []).map((s) => [s.id, s.name as string]))}
          hrefSuffix="/rutina/nueva?desde="
        />
      )}
    </>
  );
}
