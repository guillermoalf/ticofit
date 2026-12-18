import { ChevronDown } from "lucide-react";

import { InfoTip } from "@/components/ui/info-tip";
import { VOLUME_RULE, type VolumeRow } from "@/lib/routines/volume";
import { cn } from "@/lib/utils";

/** The meter runs to 25 sets; ticks mark where "óptimo" starts and ends. */
const SCALE = 25;
const pct = (n: number) => `${(Math.min(n, SCALE) / SCALE) * 100}%`;

const STATUS = {
  sub: { icon: "▼", word: "Falta", fill: "bg-muted" },
  ok: { icon: "✓", word: "Bien", fill: "bg-verde-profundo" },
  excess: { icon: "▲", word: "Exceso", fill: "bg-[var(--danger)]" },
} as const;

/**
 * Weekly sets per muscle with the rule of ticofit's Excel. Folded by default:
 * the summary line says whether the routine is optimal and what is missing;
 * open, each muscle is one row with a meter. State is always written out
 * (icon + word), never shown by colour alone.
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
  const low = rows.filter((r) => r.state === "sub");
  const high = rows.filter((r) => r.state === "excess");
  const optimal = !low.length && !high.length;
  const summary = optimal
    ? "Todos los músculos entre 6 y 20 series."
    : [low.length && `Falta: ${low.map((r) => r.label).join(", ")}`, high.length && `Exceso: ${high.map((r) => r.label).join(", ")}`]
        .filter(Boolean)
        .join(" · ");

  return (
    <details open={defaultOpen} className={cn("group/vol rounded-2xl border border-border bg-surface", className)}>
      <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-0.5 font-semibold">
              Volumen semanal
              <InfoTip
                text={`Series por semana del músculo principal de cada ejercicio. Hasta ${VOLUME_RULE.suboptimalMax}: falta. ${VOLUME_RULE.suboptimalMax + 1}–${VOLUME_RULE.optimalMax}: bien. ${VOLUME_RULE.optimalMax + 1} o más: exceso. Un ejercicio sin series no cuenta.`}
              />
            </span>
            <span
              className={cn(
                "rounded-full px-2.5 py-0.5 text-xs font-semibold",
                optimal ? "bg-verde-profundo text-crema-claro" : "border border-border-strong text-ink",
              )}
            >
              {optimal ? "✓ Óptima" : `${low.length + high.length} por ajustar`}
            </span>
            {missingSets > 0 && <span className="text-xs font-semibold">⚠︎ {missingSets} sin series</span>}
          </span>
          <span className="mt-0.5 block truncate text-sm text-muted" role="status">
            {summary}
          </span>
        </span>
        <ChevronDown size={20} aria-hidden="true" className="shrink-0 text-muted transition-transform group-open/vol:rotate-180" />
      </summary>

      <div className="border-t border-border px-4 py-4">
        <ul className="grid gap-x-8 gap-y-2 md:grid-cols-2">
          {rows.map((r) => {
            const s = STATUS[r.state];
            return (
              <li key={r.muscle} className="grid grid-cols-[6.5rem_1fr_5.5rem] items-center gap-3 text-[15px]">
                <span className="truncate">{r.label}</span>
                <span
                  className="relative h-2 rounded-full bg-surface-hover"
                  role="meter"
                  aria-label={`${r.label}: ${r.sets} series`}
                  aria-valuemin={0}
                  aria-valuemax={SCALE}
                  aria-valuenow={Math.min(r.sets, SCALE)}
                >
                  <span className={cn("absolute inset-y-0 left-0 rounded-full", s.fill)} style={{ width: pct(r.sets) }} />
                  <span aria-hidden="true" className="absolute -inset-y-1 w-px bg-border-strong" style={{ left: pct(VOLUME_RULE.suboptimalMax + 0.5) }} />
                  <span aria-hidden="true" className="absolute -inset-y-1 w-px bg-border-strong" style={{ left: pct(VOLUME_RULE.optimalMax + 0.5) }} />
                </span>
                <span className={cn("text-right tabular-nums", r.state !== "ok" && "font-semibold")}>
                  {r.sets} <span aria-hidden="true">{s.icon}</span> <span className="text-xs">{s.word}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </details>
  );
}
