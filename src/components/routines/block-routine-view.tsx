"use client";

import { useState } from "react";
import { ChevronDown, Video } from "lucide-react";

import { ExerciseVideo } from "@/components/routines/exercise-video";
import { groupBlocks, type Block, type BlockVideo } from "@/lib/routines/blocks";
import { exerciseVideo } from "@/lib/routines/library";
import { cn } from "@/lib/utils";

/**
 * A routine by blocks, read only (client portal and the desk's Rutina tab).
 * Days fold so the phone view stays short; the first day starts open. Each
 * block shows its name, the coach's text as written and its videos as chips.
 */
export function BlockRoutineView({
  blocks,
  videos,
  notes,
  startClosed = false,
}: {
  blocks: Block[];
  videos: BlockVideo[];
  notes?: string | null;
  /** Desk: every day starts folded, so a long history stays short. */
  startClosed?: boolean;
}) {
  const days = groupBlocks(blocks, videos);
  const [open, setOpen] = useState<Set<string>>(() => new Set(startClosed || !days[0] ? [] : [days[0].label]));
  const toggle = (label: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(label)) next.delete(label);
      else next.add(label);
      return next;
    });
  if (!days.length) {
    return (
      <p className="rounded-2xl border border-dashed border-border-strong bg-surface px-5 py-10 text-center text-muted">
        Sin bloques todavía.
      </p>
    );
  }
  return (
    <div className="space-y-4">
      {notes && <p className="text-[15px] whitespace-pre-line">{notes}</p>}
      {days.map((day) => {
        const isOpen = open.has(day.label);
        return (
          <section key={day.label} className="overflow-hidden rounded-2xl border border-border bg-surface">
            <button
              type="button"
              onClick={() => toggle(day.label)}
              aria-expanded={isOpen}
              className="flex w-full cursor-pointer items-center justify-between gap-3 px-5 py-4 text-left"
            >
              <span className="flex items-baseline gap-2">
                <span className="text-xl font-semibold">{day.label}</span>
                <span className="text-sm text-muted">
                  {day.blocks.length} {day.blocks.length === 1 ? "bloque" : "bloques"}
                </span>
              </span>
              <ChevronDown size={20} aria-hidden="true" className={cn("shrink-0 text-muted transition-transform", isOpen && "rotate-180")} />
            </button>
            {isOpen && (
              <div className="border-t border-border">
                {day.blocks.map(({ block, videos: vs }) => (
                  <BlockItem key={block.id} block={block} videos={vs} />
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

function BlockItem({ block, videos }: { block: Block; videos: BlockVideo[] }) {
  const [playing, setPlaying] = useState<string | null>(null);
  const playable = videos.filter((v) => exerciseVideo(v.exercise));
  const current = playable.find((v) => v.id === playing);
  return (
    <div className="border-t border-border first:border-t-0">
      {block.name.trim() && <h3 className="bg-surface-hover/60 px-5 py-2.5 font-semibold">{block.name}</h3>}
      <div className="px-5 py-4">
        {block.free_text?.trim() ? (
          <p className="text-[16px] leading-relaxed whitespace-pre-wrap">{block.free_text}</p>
        ) : (
          <p className="text-muted">Sin indicaciones para este bloque.</p>
        )}
        {videos.length > 0 && (
          <>
            <ul className="mt-4 flex flex-wrap gap-2">
              {videos.map((v) => {
                const active = playing === v.id;
                // No video yet: the name still tells the client which exercise it is.
                if (!exerciseVideo(v.exercise)) {
                  return (
                    <li key={v.id} className="inline-flex min-h-9 items-center rounded-full border border-dashed border-border-strong px-3 text-sm text-muted">
                      {v.exercise.name}
                    </li>
                  );
                }
                return (
                  <li key={v.id}>
                    <button
                      type="button"
                      aria-expanded={active}
                      onClick={() => setPlaying(active ? null : v.id)}
                      className={cn(
                        "inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-sm",
                        active ? "border-verde-profundo bg-verde-profundo text-crema-claro" : "border-border-strong hover:bg-surface-hover",
                      )}
                    >
                      <Video size={13} aria-hidden="true" />
                      <span className="max-w-[16rem] truncate">{v.exercise.name}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {current && (
              <div className="mt-3">
                <ExerciseVideo exercise={current.exercise} />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
