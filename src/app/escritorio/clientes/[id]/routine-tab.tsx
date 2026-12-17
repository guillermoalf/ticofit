import Link from "next/link";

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

  const startNew = canWrite && (
    <form action={startClientRoutineAction.bind(null, client.id)} className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor="desde">
          Empezar desde
        </label>
        <select id="desde" name="desde" defaultValue="" className="rounded-xl border border-border-strong bg-surface px-3 py-2.5 text-[16px] text-ink">
          <option value="">En blanco</option>
          {current && <option value={current.id}>Copiar la actual: {current.name}</option>}
          {(templates ?? []).map((t) => (
            <option key={t.id} value={t.id}>
              Plantilla{t.structure === "bloques" ? " por bloques" : ""}: {t.name}
            </option>
          ))}
        </select>
        <button type="submit" className="cursor-pointer rounded-full bg-verde-profundo px-5 py-2.5 text-sm font-semibold text-crema-claro">
          Crear rutina
        </button>
      </div>
      <fieldset className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[15px]">
        <legend className="sr-only">Estructura de la rutina en blanco</legend>
        <span className="text-sm text-muted">En blanco:</span>
        <label className="inline-flex cursor-pointer items-center gap-2">
          <input type="radio" name="estructura" value="ejercicios" defaultChecked className="size-4 accent-[var(--tf-verde-profundo)]" />
          Por ejercicios
        </label>
        <label className="inline-flex cursor-pointer items-center gap-2">
          <input type="radio" name="estructura" value="bloques" className="size-4 accent-[var(--tf-verde-profundo)]" />
          Por bloques
        </label>
        <span className="text-sm text-muted">Al copiar, se usa la estructura de la rutina o plantilla.</span>
      </fieldset>
    </form>
  );

  if (!current) {
    return (
      <div className="max-w-4xl space-y-4">
        <p className="rounded-2xl border border-dashed border-border-strong bg-surface px-5 py-10 text-center text-muted">
          Todavía no tiene rutina asignada.
        </p>
        {startNew}
      </div>
    );
  }

  const isBlocks = current.structure === "bloques";
  const [exercises, blockData] = await Promise.all([
    isBlocks ? Promise.resolve(new Map()) : routineExercises(supabase, current),
    isBlocks ? loadBlocks(supabase, current.id) : Promise.resolve(null),
  ]);
  return (
    <div className="max-w-4xl space-y-8">
      <section className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-2xl font-semibold">{current.name}</h2>
            <p className="text-sm text-muted">
              Asignada {current.assigned_at && formatMoment(current.assigned_at)}
              {current.assigned_by_staff && names[current.assigned_by_staff] && ` por ${names[current.assigned_by_staff]}`}
              {isBlocks ? " · por bloques" : ` · ${current.days.length} días`}
            </p>
            <ValidityNote routine={current} today={todayCR()} audience="staff" />
          </div>
          <div className="flex flex-wrap gap-2">
            {canWrite && (
              <Link href={`${base}/${current.id}`} className={pill}>
                Editar
              </Link>
            )}
            <Link href={`/imprimir/rutina/${current.id}`} className={pill}>
              Imprimir o PDF
            </Link>
          </div>
          {canDelete && (
            <OwnerDelete
              key={current.id}
              kind="routine"
              id={current.id}
              label="Borrar esta rutina"
              question={past.length ? "¿Borrar esta rutina? La anterior vuelve a ser la actual." : "¿Borrar esta rutina?"}
              done="Rutina borrada."
              className="basis-full"
            />
          )}
        </div>
        {blockData ? <BlockRoutineView {...blockData} notes={current.notes} /> : <RoutineView routine={current} exercises={exercises} />}
        <VolumePanel
          {...weeklyVolume(
            blockData
              ? blockData.videos.map((v) => ({ exercise: v.exercise, sets: v.sets }))
              : current.days.flatMap((d) => d.items.map((i) => ({ exercise: exercises.get(i.exercise_id), sets: i.sets }))),
          )}
        />
      </section>

      {startNew && (
        <section>
          <h2 className="mb-3 text-lg font-semibold">Asignar otra rutina</h2>
          <p className="mb-3 text-[15px] text-muted">La nueva reemplaza a la actual en el portal del cliente. La actual queda en el historial.</p>
          {startNew}
        </section>
      )}

      {!!past.length && (
        <section>
          <h2 className="mb-3 text-lg font-semibold">Rutinas anteriores</h2>
          <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
            {past.map((r) => (
              <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-5 py-3">
                <span className="font-semibold">{r.name}</span>
                <span className="flex flex-wrap gap-x-4 text-sm text-muted">
                  {r.assigned_at && formatMoment(r.assigned_at)}
                  {r.assigned_by_staff && names[r.assigned_by_staff] && ` · ${names[r.assigned_by_staff]}`}
                  {canWrite && (
                    r.structure === "bloques" ? (
                      <form action={startClientRoutineAction.bind(null, client.id)} className="inline">
                        <input type="hidden" name="desde" value={r.id} />
                        <button type="submit" className="cursor-pointer font-semibold text-ink underline underline-offset-2">
                          Usar como base
                        </button>
                      </form>
                    ) : (
                      <Link href={`${base}/nueva?desde=${r.id}`} className="font-semibold text-ink underline underline-offset-2">
                        Usar como base
                      </Link>
                    )
                  )}
                  {canDelete && (
                    <OwnerDelete kind="routine" id={r.id} label="Borrar" question={`¿Borrar «${r.name}»?`} done="Rutina borrada." />
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
