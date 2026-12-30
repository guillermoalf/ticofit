"use client";

import Image from "next/image";
import { useRef } from "react";

const ARROW =
  "inline-flex size-12 cursor-pointer items-center justify-center rounded-full border border-verde-profundo text-verde-profundo transition-colors hover:bg-verde-profundo hover:text-lima-claro";

/**
 * The shakes in full pages: two on a phone, three on a tablet, four on a
 * desktop. Always whole glasses inside the page margins, never cut by the
 * screen's edge. The arrows go round: after the last page comes the first.
 */
export function ShakesStrip({ fotos, alt, anterior, siguiente }: { fotos: string[]; alt: string; anterior: string; siguiente: string }) {
  const ref = useRef<HTMLUListElement>(null);
  // Where the last tap is heading: quick taps count from there, not mid-slide.
  const heading = useRef<{ page: number; at: number }>({ page: 0, at: 0 });
  const move = (dir: 1 | -1) => {
    const el = ref.current;
    if (!el) return;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const pages = Math.round(el.scrollWidth / el.clientWidth);
    const sliding = Date.now() - heading.current.at < 1000;
    const from = sliding ? heading.current.page : Math.round(el.scrollLeft / el.clientWidth);
    const page = (from + dir + pages) % pages;
    heading.current = { page, at: Date.now() };
    el.scrollTo({ left: page * el.clientWidth, behavior: smooth ? "smooth" : "auto" });
  };
  return (
    <div className="relative -mt-[9vw] px-5 lg:-mt-[7vw] lg:px-10">
      <ul ref={ref} className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {fotos.map((src, i) => (
          <li key={src} className="flex w-1/2 shrink-0 snap-start items-end justify-center px-[2%] sm:w-1/3 lg:w-1/4">
            <Image src={src} alt={`${alt} ${i + 1}`} width={620} height={1100} unoptimized loading="eager" className="h-auto max-h-[640px] w-full object-contain object-bottom" />
          </li>
        ))}
      </ul>
      <div className="mt-8 flex justify-center gap-3">
        <button type="button" aria-label={anterior} onClick={() => move(-1)} className={ARROW}>
          <span aria-hidden="true">←</span>
        </button>
        <button type="button" aria-label={siguiente} onClick={() => move(1)} className={ARROW}>
          <span aria-hidden="true">→</span>
        </button>
      </div>
    </div>
  );
}
