import type { ClientRow } from "@/app/escritorio/clientes/client-list";
import { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

const PAGE = 1000; // PostgREST's default row cap

/** Every client of these sedes, for a picker (no health data). `null` if a page fails. */
export async function loadRoster(supabase: Supabase, sedeIds: string[]): Promise<ClientRow[] | null> {
  const rows: ClientRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("clients")
      .select("id, full_name, sede_id, phone, national_id, email, user_id")
      .in("sede_id", sedeIds)
      .order("full_name")
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) return null;
    rows.push(...(data as ClientRow[]));
    if (data.length < PAGE) return rows;
  }
}
