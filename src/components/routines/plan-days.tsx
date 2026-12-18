"use client";

import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, CalendarPlus, ChevronDown, ListPlus, Pencil, Plus, Trash2, Video, VideoOff, X } from "lucide-react";

import { useLibraryFilter } from "@/app/escritorio/ejercicios/library-browser";
import { ExerciseVideo } from "@/components/routines/exercise-video";
import { describeExercise, exerciseVideo, type Exercise } from "@/lib/routines/library";
import { groupBlocks, nextDayLabel, type Block, type BlockVideo } from "@/lib/routines/blocks";
import { weeklyVolume } from "@/lib/routines/volume";
import { cn } from "@/lib/utils";
import { VolumePanel } from "./volume-panel";

/**
 * PlanDays: the day-by-day block editor shared by block templates and block
 * routines (migration 0036). The host binds the server actions in `actions`.
 * A day holds blocks; a block is a name, ONE free text (saved when the field
 * loses focus) and library exercises pinned to it as video chips.
 */

export type PlanResult = { ok: true; id?: string } | { ok: false; error: string };

export type PlanBlockActions = {
  createBlock: (dayLabel: string, name: string) => Promise<PlanResult>;
  renameBlock: (blockId: string, name: string) => Promise<PlanResult>;
  updateBlockText: (blockId: string, freeText: string) => Promise<PlanResult>;
  deleteBlock: (blockId: string) => Promise<PlanResult>;
  reorderBlocks: (dayLabel: string, ids: string[]) => Promise<PlanResult>;
  renameDay: (oldLabel: string, newLabel: string) => Promise<PlanResult>;
  attachVideo: (blockId: string, exerciseId: string) => Promise<PlanResult>;
  detachVideo: (videoId: string) => Promise<PlanResult>;
  setVideoSets: (videoId: string, sets: number | null) => Promise<PlanResult>;
  setVideoReps: (videoId: string, reps: string | null) => Promise<PlanResult>;
};

const SMALL = "inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-border-strong px-3 text-sm font-semibold hover:bg-surface-hover disabled:opacity-50";
const ICON = "inline-flex size-9 cursor-pointer items-center justify-center rounded-full text-muted hover:bg-surface-hover hover:text-ink disabled:cursor-not-allowed disabled:opacity-40";
const FIELD = "rounded-xl border border-border-strong bg-surface px-3 py-2 text-[16px] text-ink outline-none focus:border-primary";
const PLACEHOLDER = "Ejercicios del bloque";

export function PlanDays({
  blocks,
  videos,
  exercises,
  favoriteIds,
  suggestions,
  actions,
}: {
  blocks: Block[];
  videos: BlockVideo[];
  exercises: Exercise[];
  favoriteIds: string[];
  suggestions: string[];
  actions: PlanBlockActions;
}) {
  // A new day exists only here until its first block: the day is just a label on blocks.
  const [extraDays, setExtraDays] = useState<string[]>([]);
  const [picker, setPicker] = useState<{ blockId: string; label: string } | null>(null);
  const [watching, setWatching] = useState<Exercise | null>(null);
  const listId = useId();

  const days = useMemo(() => {
    const grouped = groupBlocks(blocks, videos);
    const labels = new Set(grouped.map((d) => d.label));
    const extras = extraDays.filter((l) => !labels.has(l)).map((label) => ({ label, blocks: [] as typeof grouped[number]["blocks"] }));
    return [...grouped, ...extras];
  }, [blocks, videos, extraDays]);
  const labels = days.map((d) => d.label);
  const volume = weeklyVolume(videos.map((v) => ({ exercise: v.exercise, sets: v.sets })));

  return (
    <>
      <datalist id={listId}>
        {suggestions.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>

      <div className="space-y-6">
        {days.length === 0 && (
          <p className="rounded-2xl border border-dashed border-border-strong bg-surface px-5 py-10 text-center text-muted">
            Sin días todavía.
          </p>
        )}
        {days.map((day, i) => (
          <DaySection
            key={day.label}
            defaultOpen={days.length <= 2 || i === days.length - 1}
            suggestions={suggestions}
            label={day.label}
            items={day.blocks}
            otherLabels={labels.filter((l) => l !== day.label)}
            listId={listId}
            actions={actions}
            onAddVideo={(blockId, label) => setPicker({ blockId, label })}
            onWatch={setWatching}
            onRenameEmpty={(next) => setExtraDays((prev) => prev.map((l) => (l === day.label ? next : l)))}
            onRemoveEmpty={() => setExtraDays((prev) => prev.filter((l) => l !== day.label))}
          />
        ))}
        <button type="button" onClick={() => setExtraDays((prev) => [...prev, nextDayLabel(labels)])} className={SMALL}>
          <CalendarPlus size={16} aria-hidden="true" />
          Agregar día
        </button>
      </div>
      <VolumePanel {...volume} className="mt-6" />

      {picker && (
        <ExercisePicker
          exercises={exercises}
          favoriteIds={favoriteIds}
          label={picker.label}
          onClose={() => setPicker(null)}
          onPick={(exerciseId) => actions.attachVideo(picker.blockId, exerciseId)}
        />
      )}
      {watching && <VideoDialog exercise={watching} onClose={() => setWatching(null)} />}
    </>
  );
}

// --- A day -------------------------------------------------------------------------------------

function DaySection({
  defaultOpen,
  suggestions,
  label,
  items,
  otherLabels,
  listId,
  actions,
  onAddVideo,
  onWatch,
  onRenameEmpty,
  onRemoveEmpty,
}: {
  label: string;
  items: { block: Block; videos: BlockVideo[] }[];
  otherLabels: string[];
  listId: string;
  actions: PlanBlockActions;
  onAddVideo: (blockId: string, label: string) => void;
  onWatch: (exercise: Exercise) => void;
  onRenameEmpty: (next: string) => void;
  onRemoveEmpty: () => void;
  defaultOpen: boolean;
  suggestions: string[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(defaultOpen);
  const [renaming, setRenaming] = useState(false);
  const empty = items.length === 0;

  const run = (fn: () => Promise<PlanResult>, done?: () => void) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) return void toast.error(res.error);
      done?.();
      router.refresh();
    });

  const rename = (value: string) => {
    const next = value.trim();
    if (!next || next === label) return setRenaming(false);
    if (empty) {
      if (otherLabels.includes(next)) return void toast.error("Ya hay un día con ese nombre.");
      onRenameEmpty(next);
      return setRenaming(false);
    }
    run(() => actions.renameDay(label, next), () => setRenaming(false));
  };

  const move = (index: number, delta: -1 | 1) => {
    const ids = items.map((i) => i.block.id);
    [ids[index], ids[index + delta]] = [ids[index + delta], ids[index]];
    run(() => actions.reorderBlocks(label, ids));
  };

  return (
    <section className="rounded-2xl border border-border bg-surface">
      <header className={cn("flex flex-wrap items-center justify-between gap-2 px-4 py-2", open && "border-b border-border")}>
        {renaming ? (
          <BlurInput initial={label} maxLength={40} label="Nombre del día" className="w-44" onDone={rename} />
        ) : (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              className="inline-flex min-h-11 cursor-pointer items-center gap-2 pr-1 text-left"
            >
              <ChevronDown size={18} aria-hidden="true" className={cn("shrink-0 text-muted transition-transform", !open && "-rotate-90")} />
              <h2 className="text-lg font-semibold">{label}</h2>
              <span className="text-sm text-muted">
                {items.length} {items.length === 1 ? "bloque" : "bloques"}
              </span>
            </button>
            <button
              type="button"
              aria-label={`Renombrar ${label}`}
              className={ICON}
              onClick={() => {
                setRenaming(true);
              }}
            >
              <Pencil size={14} />
            </button>
          </div>
        )}
        <div className="flex items-center gap-1.5">
          {empty && (
            <button type="button" aria-label={`Quitar ${label}`} className={ICON} onClick={onRemoveEmpty}>
              <Trash2 size={15} />
            </button>
          )}
          <AddBlockMenu
            day={label}
            suggestions={suggestions}
            disabled={pending}
            onPick={(name) =>
              run(() => actions.createBlock(label, name), () => setOpen(true))
            }
          />
        </div>
      </header>

      {!open ? null : empty ? (
        <p className="px-5 py-6 text-center text-sm text-muted">Sin bloques todavía.</p>
      ) : (
        items.map(({ block, videos }, index) => (
          <BlockCard
            key={block.id}
            block={block}
            videos={videos}
            listId={listId}
            actions={actions}
            canUp={index > 0}
            canDown={index < items.length - 1}
            onMove={(delta) => move(index, delta)}
            onAddVideo={() => onAddVideo(block.id, block.name.trim() ? `${label} · ${block.name}` : label)}
            onWatch={onWatch}
          />
        ))
      )}
    </section>
  );
}

/**
 * "Agregar bloque": one click opens the types, a second click on a type creates
 * the block. A name not in the list is typed at the bottom (Enter creates it).
 */
function AddBlockMenu({
  day,
  suggestions,
  disabled,
  onPick,
}: {
  day: string;
  suggestions: string[];
  disabled: boolean;
  onPick: (name: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const pick = (name: string) => {
    setOpen(false);
    setCustom("");
    onPick(name);
  };

  return (
    <div ref={ref} className="relative">
      <button type="button" className={SMALL} disabled={disabled} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <ListPlus size={15} aria-hidden="true" />
        Agregar bloque
      </button>
      {open && (
        <div
          role="menu"
          aria-label={`Tipo de bloque para ${day}`}
          className="absolute right-0 z-20 mt-1 w-64 overflow-hidden rounded-xl border border-border-strong bg-surface shadow-lg"
        >
          <ul className="max-h-72 overflow-y-auto py-1">
            {suggestions.map((name) => (
              <li key={name}>
                <button type="button" role="menuitem" onClick={() => pick(name)} className="w-full cursor-pointer px-4 py-2 text-left text-[15px] hover:bg-surface-hover">
                  {name}
                </button>
              </li>
            ))}
          </ul>
          <form
            method="post"
            onSubmit={(e) => {
              e.preventDefault();
              if (custom.trim()) pick(custom.trim());
            }}
            className="border-t border-border p-2"
          >
            <input
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              maxLength={60}
              placeholder="Otro nombre"
              aria-label={`Otro tipo de bloque para ${day}`}
              className={cn(FIELD, "w-full py-1.5")}
            />
          </form>
        </div>
      )}
    </div>
  );
}

// --- A block -------------------------------------------------------------------------------------

function BlockCard({
  block,
  videos,
  listId,
  actions,
  canUp,
  canDown,
  onMove,
  onAddVideo,
  onWatch,
}: {
  block: Block;
  videos: BlockVideo[];
  listId: string;
  actions: PlanBlockActions;
  canUp: boolean;
  canDown: boolean;
  onMove: (delta: -1 | 1) => void;
  onAddVideo: () => void;
  onWatch: (exercise: Exercise) => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [renaming, setRenaming] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [text, setText] = useState(block.free_text ?? "");
  const saved = useRef(block.free_text ?? "");
  const textId = useId();
  const title = block.name.trim() || "Bloque sin nombre";

  // After a refresh, take the server's text unless there are unsaved edits.
  useEffect(() => {
    const next = block.free_text ?? "";
    if (saved.current === next) return;
    saved.current = next;
    setText(next);
  }, [block.free_text]);

  const run = (fn: () => Promise<PlanResult>, done?: () => void) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) return void toast.error(res.error);
      done?.();
      router.refresh();
    });

  // Taken off at once, so a second click can't ask to remove it again.
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const shown = videos.filter((v) => !removed.has(v.id));
  const remove = (videoId: string) => {
    setRemoved((prev) => new Set(prev).add(videoId));
    start(async () => {
      const res = await actions.detachVideo(videoId);
      if (!res.ok) {
        setRemoved((prev) => {
          const next = new Set(prev);
          next.delete(videoId);
          return next;
        });
        return void toast.error(res.error);
      }
      router.refresh();
    });
  };

  const saveText = () => {
    if (text === saved.current) return;
    const value = text;
    start(async () => {
      const res = await actions.updateBlockText(block.id, value);
      if (!res.ok) return void toast.error(res.error);
      saved.current = value.trim();
    });
  };

  return (
    <div className="border-t border-border first:border-t-0">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-surface-hover/60 px-4 py-2">
        {renaming ? (
          <BlurInput
            initial={block.name}
            list={listId}
            maxLength={60}
            label="Nombre del bloque"
            className="w-56"
            onDone={(next) => {
              setRenaming(false);
              if (next !== block.name.trim()) run(() => actions.renameBlock(block.id, next));
            }}
          />
        ) : (
          <div className="flex items-center gap-1.5">
            <h3 className={cn("font-semibold", !block.name.trim() && "text-muted")}>{title}</h3>
            <button
              type="button"
              aria-label={`Renombrar bloque ${title}`}
              className={ICON}
              onClick={() => {
                setRenaming(true);
              }}
            >
              <Pencil size={14} />
            </button>
          </div>
        )}
        {confirming ? (
          <span className="flex flex-wrap items-center gap-2 text-sm">
            ¿Borrar {title} con su texto y videos?
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => actions.deleteBlock(block.id))}
              className="cursor-pointer rounded-full bg-[var(--danger)] px-3 py-1.5 font-semibold text-white disabled:opacity-60"
            >
              Sí, borrar
            </button>
            <button type="button" onClick={() => setConfirming(false)} className="cursor-pointer font-semibold underline underline-offset-2">
              No
            </button>
          </span>
        ) : (
          <div className="flex items-center gap-0.5">
            <button type="button" aria-label={`Subir ${title}`} className={ICON} disabled={!canUp || pending} onClick={() => onMove(-1)}>
              <ArrowUp size={15} />
            </button>
            <button type="button" aria-label={`Bajar ${title}`} className={ICON} disabled={!canDown || pending} onClick={() => onMove(1)}>
              <ArrowDown size={15} />
            </button>
            <button type="button" aria-label={`Borrar ${title}`} className={ICON} onClick={() => setConfirming(true)}>
              <Trash2 size={15} />
            </button>
          </div>
        )}
      </div>

      <div className="@container space-y-3 px-4 py-3">
        <label htmlFor={textId} className="sr-only">
          Contenido del bloque {title}
        </label>
        <textarea
          id={textId}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={saveText}
          rows={4}
          maxLength={5000}
          placeholder={PLACEHOLDER}
          className={cn(FIELD, "w-full resize-y leading-relaxed")}
        />
        {shown.length > 0 && (
          // A table without lines: name · series · reps · remove, aligned; two
          // columns where they fit.
          <ul className="grid gap-x-8 gap-y-3 @lg:gap-y-1.5 @4xl:grid-cols-2">
            {shown.map((v) => (
              <li key={v.id} className="grid grid-cols-[3.5rem_4.5rem_2rem] items-center gap-2 @lg:grid-cols-[minmax(0,1fr)_3.5rem_4.5rem_2rem]">
                <button
                  type="button"
                  onClick={() => onWatch(v.exercise)}
                  className="col-span-full inline-flex min-w-0 cursor-pointer items-center gap-2 text-left text-[15px] hover:underline @lg:col-span-1"
                >
                  {exerciseVideo(v.exercise) ? (
                    <Video size={15} aria-label="Con video" className="shrink-0 text-ink" />
                  ) : (
                    <VideoOff size={15} aria-label="Sin video" className="shrink-0 text-muted" />
                  )}
                  <span className="@lg:truncate">{v.exercise.name}</span>
                </button>
                <DoseInput
                  label={`Series de ${v.exercise.name}`}
                  placeholder="series"
                  initial={v.sets?.toString() ?? ""}
                  clean={(x) => x.replace(/\D/g, "").slice(0, 2)}
                  inputMode="numeric"
                  onSave={(x) => actions.setVideoSets(v.id, x ? Number(x) : null)}
                />
                <DoseInput
                  label={`Repeticiones de ${v.exercise.name}`}
                  placeholder="reps"
                  initial={v.reps ?? ""}
                  clean={(x) => x.slice(0, 20)}
                  onSave={(x) => actions.setVideoReps(v.id, x.trim() || null)}
                />
                <button
                  type="button"
                  aria-label={`Quitar ${v.exercise.name} del bloque`}
                  onClick={() => remove(v.id)}
                  className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full text-muted hover:bg-surface-hover hover:text-ink"
                >
                  <X size={14} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <button
          type="button"
          onClick={onAddVideo}
          className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-dashed border-border-strong px-3 text-sm text-muted hover:text-ink"
        >
          <Plus size={13} aria-hidden="true" />
          Agregar video
        </button>
      </div>
    </div>
  );
}

/** Series or reps of a pinned exercise, saved when the field loses focus (empty clears it). */
function DoseInput({
  label,
  placeholder,
  initial,
  clean,
  inputMode,
  onSave,
}: {
  label: string;
  placeholder: string;
  initial: string;
  clean: (value: string) => string;
  inputMode?: "numeric";
  onSave: (value: string) => Promise<PlanResult>;
}) {
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const saved = useRef(initial);
  return (
    <input
      type="text"
      inputMode={inputMode}
      value={value}
      onChange={(e) => setValue(clean(e.target.value))}
      onBlur={async () => {
        if (value === saved.current) return;
        const res = await onSave(value);
        if (!res.ok) {
          setValue(saved.current);
          return void toast.error(res.error);
        }
        saved.current = value;
        router.refresh();
      }}
      aria-label={label}
      placeholder={placeholder}
      className="w-full rounded-lg border border-border-strong bg-surface px-2 py-1 text-center text-[16px] text-ink outline-none placeholder:text-sm placeholder:text-muted focus:border-primary"
    />
  );
}

/**
 * A name edited in place: Enter or clicking away saves, Escape leaves it as it
 * was. No save/cancel buttons (CLAUDE.md: minimal UI).
 */
function BlurInput({
  initial,
  label,
  maxLength,
  list,
  className,
  onDone,
}: {
  initial: string;
  label: string;
  maxLength: number;
  list?: string;
  className?: string;
  onDone: (value: string) => void;
}) {
  const [value, setValue] = useState(initial);
  const cancelled = useRef(false);
  return (
    <input
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          cancelled.current = true;
          e.currentTarget.blur();
        }
      }}
      onBlur={() => onDone(cancelled.current ? initial : value)}
      list={list}
      autoFocus
      maxLength={maxLength}
      aria-label={label}
      className={cn(FIELD, className)}
    />
  );
}

// --- Dialogs ---------------------------------------------------------------------------------------

function useModal(onClose: () => void) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return { ref, onClose };
}

/** Library search (same filters as Ejercicios, muscle chips included) to pin a video. */
function ExercisePicker({
  exercises,
  favoriteIds,
  label,
  onClose,
  onPick,
}: {
  exercises: Exercise[];
  favoriteIds: string[];
  label: string;
  onClose: () => void;
  onPick: (exerciseId: string) => Promise<PlanResult>;
}) {
  const router = useRouter();
  const { ref } = useModal(onClose);
  const favorites = useMemo(() => new Set(favoriteIds), [favoriteIds]);
  const { visible, more, filters } = useLibraryFilter(exercises, favorites);
  const [busy, setBusy] = useState<string | null>(null);

  const pick = async (ex: Exercise) => {
    setBusy(ex.id);
    const res = await onPick(ex.id);
    setBusy(null);
    if (!res.ok) return void toast.error(res.error);
    toast.success(`${ex.name} agregado al bloque.`);
    router.refresh();
  };

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-label={`Agregar video a ${label}`}
      className="m-auto h-[min(48rem,92vh)] w-[min(48rem,94vw)] rounded-2xl border border-border bg-surface p-0 text-ink backdrop:bg-black/40"
    >
      <div className="flex h-full flex-col">
        <div className="space-y-3 border-b border-border p-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">Agregar video a {label}</h2>
            <button type="button" onClick={() => ref.current?.close()} className="cursor-pointer rounded-full bg-verde-profundo px-4 py-2 text-sm font-semibold text-crema-claro">
              Listo
            </button>
          </div>
          {filters}
        </div>
        <ul className="min-h-0 flex-1 divide-y divide-border overflow-y-auto">
          {visible.map((ex) => (
            <li key={ex.id} className="flex items-center gap-3 px-4 py-2">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{ex.name}</p>
                <p className="text-sm text-muted">
                  {describeExercise(ex) || ex.category}
                  {!exerciseVideo(ex) && " · sin video"}
                </p>
              </div>
              <button type="button" disabled={busy !== null} onClick={() => pick(ex)} className={SMALL}>
                {busy === ex.id ? "Agregando…" : "Agregar"}
              </button>
            </li>
          ))}
          {!visible.length && <li className="px-5 py-10 text-center text-muted">Ningún ejercicio coincide.</li>}
          {more && <li>{more}</li>}
        </ul>
      </div>
    </dialog>
  );
}

function VideoDialog({ exercise, onClose }: { exercise: Exercise; onClose: () => void }) {
  const { ref } = useModal(onClose);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-label={exercise.name}
      className="m-auto w-[min(44rem,94vw)] rounded-2xl border border-border bg-surface p-4 text-ink backdrop:bg-black/40"
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{exercise.name}</h2>
        <button type="button" aria-label="Cerrar" onClick={() => ref.current?.close()} className={ICON}>
          <X size={18} />
        </button>
      </div>
      <ExerciseVideo exercise={exercise} />
    </dialog>
  );
}
