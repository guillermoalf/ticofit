"use client";

import { useId } from "react";
import { Info } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * The only place an explanation may live (CLAUDE.md, "no helper text"): an ⓘ that
 * shows its text on hover or keyboard focus; screen readers read it as the description.
 */
export function InfoTip({ text, className }: { text: string; className?: string }) {
  const id = useId();
  return (
    <span className={cn("group/tip relative inline-flex align-middle", className)}>
      <button
        type="button"
        aria-label="Más información"
        aria-describedby={id}
        // Inside a <summary> a click would fold the panel: the tip only shows.
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        className="inline-flex size-6 cursor-help items-center justify-center rounded-full text-muted hover:text-ink focus-visible:text-ink"
      >
        <Info size={16} aria-hidden="true" />
      </button>
      <span
        id={id}
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-0 z-30 mb-2 w-max max-w-64 rounded-xl bg-surface px-3 py-2 text-left text-sm font-normal text-ink opacity-0 shadow-lg ring-1 ring-border transition-opacity group-hover/tip:opacity-100 group-focus-within/tip:opacity-100"
      >
        {text}
      </span>
    </span>
  );
}
