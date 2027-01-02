"use client";

import { useId, useRef } from "react";
import { Info } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * The only place an explanation may live (CLAUDE.md, "no helper text"): an ⓘ that
 * shows its text on hover or keyboard focus; screen readers read it as the description.
 */
export function InfoTip({ text, className }: { text: string; className?: string }) {
  const id = useId();
  const tip = useRef<HTMLSpanElement>(null);
  /** Slides the tip left when it would pass the right edge of the screen. */
  const fit = () => {
    const el = tip.current;
    if (!el) return;
    el.style.left = "0px";
    const over = el.getBoundingClientRect().right + 16 - document.documentElement.clientWidth;
    if (over > 0) el.style.left = `${-over}px`;
  };
  return (
    <span onMouseEnter={fit} onFocus={fit} className={cn("group/tip relative inline-flex align-middle", className)}>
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
        ref={tip}
        id={id}
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-0 z-30 mb-2 hidden w-max max-w-64 rounded-xl bg-surface px-3 py-2 text-left text-sm font-normal text-ink shadow-lg ring-1 ring-border group-hover/tip:block group-focus-within/tip:block"
      >
        {text}
      </span>
    </span>
  );
}
