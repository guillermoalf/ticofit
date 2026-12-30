"use client";

import Image from "next/image";
import { useRef } from "react";

const ARROW =
  "inline-flex size-12 cursor-pointer items-center justify-center rounded-full border border-verde-profundo text-verde-profundo transition-colors hover:bg-verde-profundo hover:text-lima-claro";

/** The shakes side by side, swiped or moved with the arrows. */
export function ShakesStrip({ fotos, alt, anterior, siguiente }: { fotos: string[]; alt: string; anterior: string; siguiente: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const move = (dir: 1 | -1) => {
    const el = ref.current;
    if (!el) return;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: dir * el.clientWidth * 0.7, behavior: smooth ? "smooth" : "auto" });
  };
  return (
    <>
      <div
        ref={ref}
        className="relative -mt-[9vw] flex items-end gap-[4vw] overflow-x-auto px-5 pt-4 pb-2 [scrollbar-width:none] lg:-mt-[7vw] lg:gap-[3vw] lg:px-10 [&::-webkit-scrollbar]:hidden"
      >
        {fotos.map((src, i) => (
          <Image
            key={src}
            src={src}
            alt={`${alt} ${i + 1}`}
            width={620}
            height={1100}
            sizes="(min-width: 1024px) 22vw, 50vw"
            className="h-[84vw] max-h-[600px] w-auto max-w-none shrink-0 lg:h-[38vw]"
          />
        ))}
      </div>
      <div className="mt-8 flex justify-center gap-3">
        <button type="button" aria-label={anterior} onClick={() => move(-1)} className={ARROW}>
          <span aria-hidden="true">←</span>
        </button>
        <button type="button" aria-label={siguiente} onClick={() => move(1)} className={ARROW}>
          <span aria-hidden="true">→</span>
        </button>
      </div>
    </>
  );
}
