"use client";

import { useId, useState, useTransition } from "react";
import { ChevronRight } from "lucide-react";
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
  setVideoRepsAction,
  setVideoSetsAction,
  updateBlockTextAction,
} from "@/app/escritorio/ejercicios/bloques-actions";
import type { Block, BlockVideo } from "@/lib/routines/blocks";
import type { Exercise } from "@/lib/routines/library";
import { PlanDays, type PlanBlockActions } from "./plan-days";

const FIELD = "w-full rounded-xl border border-border-strong bg-surface px-3 py-2.5 text-[16px] text-ink outline-none focus:border-primary";

/**
 * A routine (or template) by blocks: the days first, then the weekly volume,
 * then its name, validity and notes folded at the bottom. Everything saves as
 * you go (fields on blur); the back link on top is the way out.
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
}: {
  routineId: string;
  forClient: boolean;
  initial: { name: string; notes: string; valid_weeks: number };
  blocks: Block[];
  videos: BlockVideo[];
  exercises: Exercise[];
  favoriteIds: string[];
  suggestions: string[];
}) {
  const router = useRouter();
  const id = useId();
  const [pending, start] = useTransition();
  const [meta, setMeta] = useState(initial);
  const [saved, setSaved] = useState(initial);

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
    setVideoReps: setVideoRepsAction,
  };

  const save = (next: typeof meta) => {
    if (!next.name.trim()) return void setMeta({ ...next, name: saved.name });
    if (next.name === saved.name && next.notes === saved.notes && next.valid_weeks === saved.valid_weeks) return;
    start(async () => {
      const res = await saveBlockRoutineMetaAction(routineId, {
        name: next.name.trim(),
        notes: next.notes,
        ...(forClient ? { valid_weeks: next.valid_weeks } : {}),
      });
      if (!res.ok) return void toast.error(res.error);
      setSaved(next);
      router.refresh();
    });
  };

  return (
    <div className="max-w-4xl space-y-6">
      <PlanDays
        blocks={blocks}
        videos={videos}
        exercises={exercises}
        favoriteIds={favoriteIds}
        suggestions={suggestions}
        actions={actions}
      />

      <details className="group/meta rounded-2xl border border-border bg-surface">
        <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 [&::-webkit-details-marker]:hidden">
          <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-muted transition-transform group-open/meta:rotate-90" />
          <span className="font-semibold">{forClient ? "Datos de la rutina" : "Datos de la plantilla"}</span>
          {pending && <span className="text-sm text-muted">Guardando…</span>}
        </summary>
        <div className="grid gap-4 border-t border-border p-4 sm:grid-cols-[1fr_10rem]">
          <div>
            <label htmlFor={`${id}-n`} className="mb-1.5 block text-sm text-muted">
              Nombre
            </label>
            <input
              id={`${id}-n`}
              value={meta.name}
              onChange={(e) => setMeta({ ...meta, name: e.target.value })}
              onBlur={() => save(meta)}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
              maxLength={80}
              required
              className={FIELD}
            />
          </div>
          {forClient && (
            <div>
              <label htmlFor={`${id}-w`} className="mb-1.5 block text-sm text-muted">
                Vigencia
              </label>
              <select
                id={`${id}-w`}
                value={meta.valid_weeks}
                onChange={(e) => {
                  const next = { ...meta, valid_weeks: Number(e.target.value) };
                  setMeta(next);
                  save(next);
                }}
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
              Notas para el cliente
            </label>
            <textarea
              id={`${id}-o`}
              value={meta.notes}
              onChange={(e) => setMeta({ ...meta, notes: e.target.value })}
              onBlur={() => save(meta)}
              rows={2}
              maxLength={2000}
              className={FIELD}
            />
          </div>
        </div>
      </details>
    </div>
  );
}
