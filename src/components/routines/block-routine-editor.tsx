"use client";

import { useId, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import {
  attachVideoAction,
  createBlockAction,
  deleteBlockAction,
  detachVideoAction,
  renameBlockAction,
  renameDayAction,
  reorderBlocksAction,
  saveBlockRoutineMetaAction,
  setVideoSetsAction,
  updateBlockTextAction,
} from "@/app/escritorio/ejercicios/bloques-actions";
import type { Block, BlockVideo } from "@/lib/routines/blocks";
import type { Exercise } from "@/lib/routines/library";
import { PlanDays, type PlanBlockActions } from "./plan-days";

const FIELD = "w-full rounded-xl border border-border-strong bg-surface px-3 py-2.5 text-[16px] text-ink outline-none focus:border-primary";

/**
 * A routine (or template) by blocks: its name, validity and notes on top, the
 * days and blocks below. Blocks save as you go; the top form has its own button.
 */
export function BlockRoutineEditor({
  routineId,
  forClient,
  initial,
  blocks,
  videos,
  exercises,
  favoriteIds,
  suggestions,
  doneHref,
}: {
  routineId: string;
  forClient: boolean;
  initial: { name: string; notes: string; valid_weeks: number };
  blocks: Block[];
  videos: BlockVideo[];
  exercises: Exercise[];
  favoriteIds: string[];
  suggestions: string[];
  doneHref: string;
}) {
  const router = useRouter();
  const id = useId();
  const [pending, start] = useTransition();
  const [meta, setMeta] = useState(initial);

  const actions: PlanBlockActions = {
    createBlock: (day, name) => createBlockAction(routineId, day, name),
    renameBlock: renameBlockAction,
    updateBlockText: updateBlockTextAction,
    deleteBlock: deleteBlockAction,
    reorderBlocks: (day, ids) => reorderBlocksAction(routineId, day, ids),
    renameDay: (oldLabel, newLabel) => renameDayAction(routineId, oldLabel, newLabel),
    attachVideo: attachVideoAction,
    detachVideo: detachVideoAction,
    setVideoSets: setVideoSetsAction,
  };

  return (
    <div className="max-w-4xl space-y-8">
      <form
        method="post"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const res = await saveBlockRoutineMetaAction(routineId, {
              name: meta.name,
              notes: meta.notes,
              ...(forClient ? { valid_weeks: meta.valid_weeks } : {}),
            });
            if (!res.ok) return void toast.error(res.error);
            toast.success("Guardado.");
            router.refresh();
          });
        }}
        className="grid gap-4 rounded-2xl border border-border bg-surface p-4 sm:grid-cols-[1fr_10rem]"
      >
        <div>
          <label htmlFor={`${id}-n`} className="mb-1.5 block text-sm text-muted">
            Nombre de la rutina
          </label>
          <input id={`${id}-n`} value={meta.name} onChange={(e) => setMeta({ ...meta, name: e.target.value })} maxLength={80} required className={FIELD} />
        </div>
        {forClient && (
          <div>
            <label htmlFor={`${id}-w`} className="mb-1.5 block text-sm text-muted">
              Vigencia
            </label>
            <select
              id={`${id}-w`}
              value={meta.valid_weeks}
              onChange={(e) => setMeta({ ...meta, valid_weeks: Number(e.target.value) })}
              className={FIELD}
            >
              {[4, 5, 6].map((w) => (
                <option key={w} value={w}>
                  {w} semanas
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="sm:col-span-2">
          <label htmlFor={`${id}-o`} className="mb-1.5 block text-sm text-muted">
            Notas para el cliente (opcional)
          </label>
          <textarea id={`${id}-o`} value={meta.notes} onChange={(e) => setMeta({ ...meta, notes: e.target.value })} rows={2} maxLength={2000} className={FIELD} />
        </div>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <button type="submit" disabled={pending} className="cursor-pointer rounded-full bg-verde-profundo px-5 py-2.5 text-sm font-semibold text-crema-claro disabled:opacity-60">
            {pending ? "Guardando…" : "Guardar datos"}
          </button>
          <Link href={doneHref} className="text-sm font-semibold underline underline-offset-2">
            Listo
          </Link>
          <span className="text-sm text-muted">El texto de cada bloque se guarda solo al salir del campo.</span>
        </div>
      </form>

      <PlanDays
        blocks={blocks}
        videos={videos}
        exercises={exercises}
        favoriteIds={favoriteIds}
        suggestions={suggestions}
        actions={actions}
      />
    </div>
  );
}
