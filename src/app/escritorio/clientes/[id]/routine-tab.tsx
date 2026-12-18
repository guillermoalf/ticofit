import Link from "next/link";
import { ChevronDown, Download, Pencil } from "lucide-react";

import { OwnerDelete } from "@/components/desk/owner-delete";
import { BlockRoutineView } from "@/components/routines/block-routine-view";
import { ValidityNote } from "@/components/routines/validity-note";
import { VolumePanel } from "@/components/routines/volume-panel";
import { loadBlocks } from "@/lib/routines/blocks";
import { weeklyVolume } from "@/lib/routines/volume";
import { startClientRoutineAction } from "../../ejercicios/bloques-actions";
import { formatDate, formatMoment, todayCR } from "@/lib/clients/body";
import type { Client } from "@/lib/clients/types";
import { ROUTINE_SELECT, routineValidity, type Routine } from "@/lib/routines/library";
import { can, type StaffContext } from "@/lib/staff/permissions";
import { createClient } from "@/lib/supabase/server";

const iconBtn = "inline-flex size-9 items-center justify-center rounded-full text-ink hover:bg-surface-hover";

export async function RoutineTab({ client, staff }: { client: Client; staff: StaffContext }) {
  const supabase = await createClient();
  const [{ data, error }, { data: people }] = await Promise.all([
    supabase.from("client_routines").select(ROUTINE_SELECT).eq("client_id", client.id).order("assigned_at", { ascending: false }).limit(20),
    supabase.from("staff").select("id, full_name"),
  ]);
  if (error) {
    return (
      <p role="alert" className="font-semibold text-[var(--danger)]">
        No se pudo cargar la rutina. Recargá la página.
      </p>
    );
  }
  const routines = (data ?? []) as Routine[];
  const [current, ...past] = routines;
  const names = Object.fromEntries((people ?? []).map((p) => [p.id as string, p.full_name as string]));
  const canWrite = can(staff, "routines.write");
  const canDelete = can(staff, "data.delete");
  const base = `/escritorio/clientes/${client.id}/rutina`;

  // A new routine always starts blank; the current one moves to the history.
  const download = current && (
    <Link
      href={`/imprimir/rutina/${current.id}`}
      aria-label="Descargar PDF"
      title="Descargar PDF"
      className="inline-flex size-10 items-center justify-center rounded-full border border-border-strong text-ink hover:bg-surface-hover"
    >
      <Download size={18} aria-hidden="true" />
    </Link>
  );
  const top = (
    <div className="flex items-center justify-end gap-2">
      {download}
      {canWrite && (
        <form action={startClientRoutineAction.bind(null, client.id)}>
          <button type="submit" className="cursor-pointer rounded-full bg-verde-profundo px-5 py-2.5 text-sm font-semibold text-crema-claro">
            Nueva rutina
          </button>
        </form>
      )}
    </div>
  );

  if (!current) {
    return (
      <div className="max-w-4xl space-y-4">
        {top}
        <p className="rounded-2xl border border-dashed border-border-strong bg-surface px-5 py-8 text-center text-muted">Sin rutina todavía.</p>
      </div>
    );
  }

  const blockData = await loadBlocks(supabase, current.id);
  const dayCount = new Set(blockData.blocks.map((b) => b.day_label)).size;
  const today = todayCR();
  const validity = routineValidity(current, today);
  const volume = weeklyVolume(blockData.videos.map((v) => ({ exercise: v.exercise, sets: v.sets })));

  return (
    <div className="max-w-4xl space-y-5">
      {top}

      <details open className="group/actual rounded-2xl border border-border bg-surface">
        <summary className="flex cursor-pointer list-none items-start justify-between gap-4 px-5 py-4 [&::-webkit-details-marker]:hidden">
          <div className="min-w-0">
            <p className="text-xs font-semibold tracking-[1.2px] text-muted uppercase">Rutina actual</p>
            <h2 className="text-2xl font-semibold">{current.name}</h2>
            {validity && validity.state !== "ok" && <ValidityNote routine={current} today={today} audience="staff" />}
          </div>
          <ChevronDown size={22} aria-hidden="true" className="mt-1 shrink-0 text-muted transition-transform group-open/actual:rotate-180" />
        </summary>
        <div className="space-y-4 border-t border-border px-5 py-4">
          <BlockRoutineView {...blockData} notes={current.notes} startClosed />
          <VolumePanel {...volume} />
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <p className="text-sm text-muted">
              {dayCount} {dayCount === 1 ? "día" : "días"}
              {current.assigned_at && ` · asignada ${formatMoment(current.assigned_at)}`}
              {current.assigned_by_staff && names[current.assigned_by_staff] && ` por ${names[current.assigned_by_staff]}`}
              {validity?.state === "ok" && ` · vigente hasta el ${formatDate(validity.ends)}`}
            </p>
            <div className="flex items-center gap-1">
              {canWrite && (
                <Link href={`${base}/${current.id}`} aria-label="Editar rutina" title="Editar" className={iconBtn}>
                  <Pencil size={18} aria-hidden="true" />
                </Link>
              )}
              {canDelete && (
                <OwnerDelete
                  key={current.id}
                  kind="routine"
                  id={current.id}
                  label="Borrar rutina"
                  icon
                  question={past.length ? "¿Borrar esta rutina? La anterior vuelve a ser la actual." : "¿Borrar esta rutina?"}
                  done="Rutina borrada."
                />
              )}
            </div>
          </div>
        </div>
      </details>

      {!!past.length && (
        <details className="group/past rounded-2xl border border-border bg-surface">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 [&::-webkit-details-marker]:hidden">
            <h2 className="text-lg font-semibold">
              Rutinas anteriores <span className="font-normal text-muted">({past.length})</span>
            </h2>
            <ChevronDown size={20} aria-hidden="true" className="shrink-0 text-muted transition-transform group-open/past:rotate-180" />
          </summary>
          <ul className="divide-y divide-border border-t border-border">
            {past.map((r) => (
              <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-5 py-3">
                <span className="font-semibold">{r.name}</span>
                <span className="flex flex-wrap items-baseline gap-x-4 text-sm text-muted">
                  {r.assigned_at && formatMoment(r.assigned_at)}
                  {r.assigned_by_staff && names[r.assigned_by_staff] && ` · ${names[r.assigned_by_staff]}`}
                  <Link href={`/imprimir/rutina/${r.id}`} className="font-semibold text-ink underline underline-offset-2">
                    Ver
                  </Link>
                  {canDelete && (
                    <OwnerDelete kind="routine" id={r.id} label={`Borrar «${r.name}»`} icon className="self-center" question={`¿Borrar «${r.name}»?`} done="Rutina borrada." />
                  )}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
