import { ChevronDown } from "lucide-react";

import { InfoTip } from "@/components/ui/info-tip";
import { VOLUME_RULE, type VolumeRow } from "@/lib/routines/volume";
import { cn } from "@/lib/utils";

/** The meter runs to 25 sets. */
const SCALE = 25;
const at = (n: number) => (Math.min(n, SCALE) / SCALE) * 100;

/**
 * One way only: red where it falls short, green once it reaches the optimal range.
 * The stop comes from VOLUME_RULE, so a new threshold moves the colours too.
 * The limits (including excess) live in the InfoTip, not on the bar.
 */
const GRADIENT = (() => {
  const lo = at(VOLUME_RULE.suboptimalMax + 0.5);
  return `linear-gradient(to right, #d9534f 0%, #f0ad4e ${lo - 6}%, #7cbf6b ${lo + 2}%, #7cbf6b 100%)`;
})();

const WORD = { sub: "falta", ok: "óptimo", excess: "exceso" } as const;

/**
 * Weekly sets per muscle with the rule of ticofit's Excel. Folded: the title and
 * how many muscles need work. Open: one red-to-green meter per muscle, the knob
 * carrying the number of sets. No legend: the colour under the knob is the answer.
 */
export function VolumePanel({
  rows,
  missingSets,
  defaultOpen = false,
  className,
}: {
  rows: VolumeRow[];
  missingSets: number;
  defaultOpen?: boolean;
  className?: string;
}) {
  const off = rows.filter((r) => r.state !== "ok").length;
  const tip = `Series por semana de cada músculo. Óptimo: ${VOLUME_RULE.suboptimalMax + 1} a ${VOLUME_RULE.optimalMax}. Menos falta; más de ${VOLUME_RULE.optimalMax} es exceso.${
    missingSets > 0 ? ` ${missingSets} ${missingSets === 1 ? "ejercicio sin series no cuenta" : "ejercicios sin series no cuentan"}.` : ""
  }`;
  return (
    <details open={defaultOpen} className={cn("group/vol rounded-2xl border border-border bg-surface", className)}>
      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <span className="font-semibold">Volumen semanal</span>
        <InfoTip text={tip} />
        <span
          className={cn(
            "rounded-full px-2.5 py-0.5 text-xs font-semibold",
            off ? "border border-border-strong text-ink" : "bg-verde-profundo text-crema-claro",
          )}
        >
          {off ? `${off} por ajustar` : "✓ Óptima"}
        </span>
        <ChevronDown size={20} aria-hidden="true" className="ml-auto shrink-0 text-muted transition-transform group-open/vol:rotate-180" />
      </summary>

      <div className="border-t border-border px-4 py-5">
        <ul className="grid gap-x-10 gap-y-4 md:grid-cols-2">
          {rows.map((r) => (
            <li key={r.muscle} className="grid grid-cols-[6.5rem_1fr] items-center gap-3 text-[15px]">
              <span className="truncate">{r.label}</span>
              <span
                className="relative mx-3 h-2 rounded-full"
                style={{ background: GRADIENT }}
                role="meter"
                aria-label={`${r.label}: ${r.sets} series`}
                aria-valuetext={`${r.sets} series, ${WORD[r.state]}`}
                aria-valuemin={0}
                aria-valuemax={SCALE}
                aria-valuenow={Math.min(r.sets, SCALE)}
              >
                <span
                  aria-hidden="true"
                  className="absolute top-1/2 flex size-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-surface text-[11px] font-semibold tabular-nums shadow ring-2 ring-ink"
                  style={{ left: `${at(r.sets)}%` }}
                >
                  {r.sets > SCALE ? `${SCALE}+` : r.sets}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}
