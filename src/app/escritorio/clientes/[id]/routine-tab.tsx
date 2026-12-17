import Link from "next/link";
import { ChevronDown } from "lucide-react";

import { OwnerDelete } from "@/components/desk/owner-delete";
import { BlockRoutineView } from "@/components/routines/block-routine-view";
import { RoutineView, ValidityNote } from "@/components/routines/routine-view";
import { VolumePanel } from "@/components/routines/volume-panel";
import { loadBlocks } from "@/lib/routines/blocks";
import { weeklyVolume } from "@/lib/routines/volume";
import { startClientRoutineAction } from "../../ejercicios/bloques-actions";
import { formatMoment, todayCR } from "@/lib/clients/body";
import type { Client } from "@/lib/clients/types";
import { ROUTINE_SELECT, normalizeRoutine, type Routine } from "@/lib/routines/library";
import { routineExercises } from "@/lib/routines/server";
import { can, type StaffContext } from "@/lib/staff/permissions";
import { createClient } from "@/lib/supabase/server";

const pill = "rounded-full border border-border-strong px-4 py-2 text-sm font-semibold hover:bg-surface-hover";

export async function RoutineTab({ client, staff }: { client: Client; staff: StaffContext }) {
  const supabase = await createClient();
  const [{ data, error }, { data: templates }, { data: people }] = await Promise.all([
    supabase.from("client_routines").select(ROUTINE_SELECT).eq("client_id", client.id).order("assigned_at", { ascending: false }).limit(20),
    supabase.from("client_routines").select("id, name, structure").is("client_id", null).eq("sede_id", client.sede_id).order("name"),
    supabase.from("staff").select("id, full_name"),
  ]);
  if (error) {
    return (
      <p role="alert" className="font-semibold text-[var(--danger)]">
        No se pudo cargar la rutina. Recargá la página.
      </p>
    );
  }
  const routines = ((data ?? []) as never[]).map(normalizeRoutine) as Routine[];
  const [current, ...past] = routines;
  const names = Object.fromEntries((people ?? []).map((p) => [p.id as string, p.full_name as string]));
  const canWrite = can(staff, "routines.write");
  const canDelete = can(staff, "data.delete");
  const base = `/escritorio/clientes/${client.id}/rutina`;

  const blockSources = [
    ...(current?.structure === "bloques" ? [{ id: current.id, label: `Copiar la actual: ${current.name}` }] : []),
    ...((templates ?? []) as { id: string; name: string; structure: string }[])
      .filter((t) => t.structure === "bloques")
      .map((t) => ({ id: t.id, label: `Plantilla: ${t.name}` })),
  ];

  // One line: where the new routine starts from, and create. It becomes the
  // current one; the previous stays in the history below.
  const startNew = canWrite && (
    <form
      action={startClientRoutineAction.bind(null, client.id)}
      className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-border bg-surface px-4 py-3"
    >
      <label htmlFor="desde" className="text-[15px] font-semibold">
        Nueva rutina
      </label>
      <select id="desde" name="desde" defaultValue="" className="min-w-0 flex-1 rounded-xl border border-border-strong bg-surface px-3 py-2 text-[16px] text-ink sm:max-w-xs">
        <option value="">En blanco</option>
        {blockSources.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
      <button type="submit" className="cursor-pointer rounded-full bg-verde-profundo px-5 py-2 text-sm font-semibold text-crema-claro">
        Crear
      </button>
      {current && <span className="basis-full text-sm text-muted">Pasa a ser la rutina actual; la de ahora queda en el historial.</span>}
    </form>
  );

  if (!current) {
    return (
      <div className="max-w-4xl space-y-4">
        {startNew}
        <p className="rounded-2xl border border-dashed border-border-strong bg-surface px-5 py-8 text-center text-muted">Sin rutina todavía.</p>
      </div>
    );
  }

  const isBlocks = current.structure === "bloques";
  const [exercises, blockData] = await Promise.all([
    isBlocks ? Promise.resolve(new Map()) : routineExercises(supabase, current),
    isBlocks ? loadBlocks(supabase, current.id) : Promise.resolve(null),
  ]);
  const dayCount = blockData ? new Set(blockData.blocks.map((b) => b.day_label)).size : current.days.length;
  const volume = weeklyVolume(
    blockData
      ? blockData.videos.map((v) => ({ exercise: v.exercise, sets: v.sets }))
      : current.days.flatMap((d) => d.items.map((i) => ({ exercise: exercises.get(i.exercise_id), sets: i.sets }))),
  );

  return (
    <div className="max-w-4xl space-y-5">
      {startNew}

      <details open className="group/actual rounded-2xl border border-border bg-surface">
        <summary className="flex cursor-pointer list-none items-start justify-between gap-4 px-5 py-4 [&::-webkit-details-marker]:hidden">
          <div className="min-w-0">
            <p className="text-xs font-semibold tracking-[1.2px] text-muted uppercase">Rutina actual</p>
            <h2 className="text-2xl font-semibold">{current.name}</h2>
            <p className="text-sm text-muted">
              {dayCount} {dayCount === 1 ? "día" : "días"}
              {current.assigned_at && ` · asignada ${formatMoment(current.assigned_at)}`}
              {current.assigned_by_staff && names[current.assigned_by_staff] && ` por ${names[current.assigned_by_staff]}`}
            </p>
            <ValidityNote routine={current} today={todayCR()} audience="staff" />
          </div>
          <ChevronDown size={22} aria-hidden="true" className="mt-1 shrink-0 text-muted transition-transform group-open/actual:rotate-180" />
        </summary>
        <div className="space-y-4 border-t border-border px-5 py-4">
          <div className="flex flex-wrap items-center gap-2">
            {canWrite && (
              <Link href={`${base}/${current.id}`} className={pill}>
                Editar
              </Link>
            )}
            <Link href={`/imprimir/rutina/${current.id}`} className={pill}>
              Imprimir o PDF
            </Link>
            {canDelete && (
              <OwnerDelete
                key={current.id}
                kind="routine"
                id={current.id}
                label="Borrar"
                question={past.length ? "¿Borrar esta rutina? La anterior vuelve a ser la actual." : "¿Borrar esta rutina?"}
                done="Rutina borrada."
                className="ml-auto"
              />
            )}
          </div>
          <VolumePanel {...volume} />
          {blockData ? (
            <BlockRoutineView {...blockData} notes={current.notes} startClosed />
          ) : (
            <RoutineView routine={current} exercises={exercises} />
          )}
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
                  {canWrite && r.structure === "bloques" && (
                    <form action={startClientRoutineAction.bind(null, client.id)} className="inline">
                      <input type="hidden" name="desde" value={r.id} />
                      <button type="submit" className="cursor-pointer font-semibold text-ink underline underline-offset-2">
                        Usar como base
                      </button>
                    </form>
                  )}
                  {canDelete && (
                    <OwnerDelete kind="routine" id={r.id} label="Borrar" question={`¿Borrar «${r.name}»?`} done="Rutina borrada." />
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
