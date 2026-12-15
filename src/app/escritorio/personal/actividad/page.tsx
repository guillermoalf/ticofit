import Link from "next/link";

import { DeskPageHeader } from "@/components/desk/page-header";
import { formatMoment, todayCR } from "@/lib/clients/body";
import { activeSedeIds, requireStaff } from "@/lib/staff/context";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const PAGE = 1000; // PostgREST's default row cap
const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

type RoutineRow = {
  id: string;
  name: string;
  client_id: string;
  assigned_at: string;
  assigned_by_staff: string | null;
  client: { full_name: string } | null;
};
type MeasurementRow = { measured_on: string; measured_by_staff: string | null };

/** Every page of a query that may hold more rows than one request returns. */
async function all<T>(fetchPage: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await fetchPage(from, from + PAGE - 1);
    if (error || !Array.isArray(data)) break;
    rows.push(...(data as T[]));
    if (data.length < PAGE) break;
  }
  return rows;
}

/**
 * Owners only: how many routines and measurements each employee made, this
 * month and in total, and every routine with the coach who assigned it.
 */
export default async function ActividadPage({ searchParams }: { searchParams: Promise<{ persona?: string }> }) {
  const staff = await requireStaff("data.delete");
  const { persona } = await searchParams;
  const supabase = await createClient();
  const sedeIds = await activeSedeIds(staff);
  const monthStart = `${todayCR().slice(0, 7)}-01`;

  const [{ data: people }, routines, measurements] = await Promise.all([
    supabase.from("staff").select("id, full_name, active").order("full_name"),
    all<RoutineRow>((from, to) =>
      supabase
        .from("client_routines")
        .select("id, name, client_id, assigned_at, assigned_by_staff, client:clients(full_name)")
        .not("client_id", "is", null)
        .in("sede_id", sedeIds)
        .order("assigned_at", { ascending: false })
        .order("id")
        .range(from, to),
    ),
    all<MeasurementRow>((from, to) =>
      supabase
        .from("client_measurements")
        .select("measured_on, measured_by_staff, client:clients!inner(sede_id)")
        .in("client.sede_id", sedeIds)
        .order("measured_on", { ascending: false })
        .range(from, to),
    ),
  ]);

  const names = new Map((people ?? []).map((p) => [p.id as string, p.full_name as string]));
  const stats = new Map<string, { rutinas: number; rutinasMes: number; mediciones: number; medicionesMes: number }>();
  const bump = (id: string | null) => {
    const key = id ?? "";
    if (!stats.has(key)) stats.set(key, { rutinas: 0, rutinasMes: 0, mediciones: 0, medicionesMes: 0 });
    return stats.get(key)!;
  };
  for (const r of routines) {
    const s = bump(r.assigned_by_staff);
    s.rutinas++;
    if (r.assigned_at.slice(0, 10) >= monthStart) s.rutinasMes++;
  }
  for (const m of measurements) {
    const s = bump(m.measured_by_staff);
    s.mediciones++;
    if (m.measured_on >= monthStart) s.medicionesMes++;
  }
  const rows = [...stats.entries()]
    .map(([id, s]) => ({ id, name: id ? (names.get(id) ?? "Persona borrada") : "Sin registrar", ...s }))
    .sort((a, b) => b.rutinas - a.rutinas || a.name.localeCompare(b.name));

  const filtro = persona && UUID_RE.test(persona) ? persona : null;
  const lista = filtro ? routines.filter((r) => r.assigned_by_staff === filtro) : routines;
  const mes = new Intl.DateTimeFormat("es-CR", { month: "long" }).format(new Date(`${monthStart}T12:00:00`));
  const th = "px-4 py-2.5 text-left text-[12px] font-semibold tracking-[1px] text-muted uppercase";
  const td = "px-4 py-3 tabular-nums";

  return (
    <>
      <Link href="/escritorio/personal" className="mb-3 inline-block text-sm text-muted hover:text-ink">
        ← Personal
      </Link>
      <DeskPageHeader
        title="Actividad del personal"
        description="Cuántas rutinas asignó y cuántas mediciones hizo cada persona, y quién asignó cada rutina."
      />

      <div className="mb-10 overflow-x-auto rounded-2xl border border-border bg-surface">
        <table className="w-full min-w-[560px] text-[15px]">
          <thead className="border-b border-border">
            <tr>
              <th className={th}>Persona</th>
              <th className={th}>Rutinas en {mes}</th>
              <th className={th}>Rutinas en total</th>
              <th className={th}>Mediciones en {mes}</th>
              <th className={th}>Mediciones en total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-muted">
                  Todavía no hay rutinas ni mediciones.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id || "none"} className={cn(filtro === r.id && "bg-surface-hover")}>
                  <td className="px-4 py-3 font-semibold">
                    {r.id ? (
                      <Link href={`/escritorio/personal/actividad?persona=${r.id}`} className="underline-offset-2 hover:underline">
                        {r.name}
                      </Link>
                    ) : (
                      r.name
                    )}
                  </td>
                  <td className={td}>{r.rutinasMes}</td>
                  <td className={td}>{r.rutinas}</td>
                  <td className={td}>{r.medicionesMes}</td>
                  <td className={td}>{r.mediciones}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <section>
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="text-lg font-semibold">
            {filtro ? `Rutinas asignadas por ${names.get(filtro) ?? "esta persona"}` : "Todas las rutinas asignadas"}
          </h2>
          {filtro && (
            <Link href="/escritorio/personal/actividad" className="text-sm font-semibold underline underline-offset-2">
              Ver todas
            </Link>
          )}
        </div>
        {lista.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border-strong bg-surface px-5 py-10 text-center text-muted">
            No hay rutinas asignadas.
          </p>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
            {lista.slice(0, 300).map((r) => (
              <li key={r.id}>
                <Link
                  href={`/escritorio/clientes/${r.client_id}?tab=rutina`}
                  className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-0.5 px-5 py-3 hover:bg-surface-hover"
                >
                  <span className="min-w-0">
                    <span className="font-semibold">{r.name}</span>
                    <span className="text-muted"> · {r.client?.full_name ?? "Cliente"}</span>
                  </span>
                  <span className="text-sm text-muted">
                    {formatMoment(r.assigned_at)} · {r.assigned_by_staff ? (names.get(r.assigned_by_staff) ?? "Persona borrada") : "Sin registrar"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
