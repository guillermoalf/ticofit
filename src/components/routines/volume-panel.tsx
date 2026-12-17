import { VOLUME_RULE, type VolumeRow } from "@/lib/routines/volume";
import { cn } from "@/lib/utils";

const STATE = {
  sub: { icon: "▼", text: "Subóptimo: faltan series" },
  ok: { icon: "✓", text: "Óptimo" },
  excess: { icon: "▲", text: "Excesivo" },
} as const;

/**
 * Weekly sets per muscle with the Excel's rating. The state is always written
 * out (icon + word), never shown by colour alone.
 */
export function VolumePanel({ rows, missingSets, className }: { rows: VolumeRow[]; missingSets: number; className?: string }) {
  const needs = rows.filter((r) => r.state !== "ok");
  return (
    <section aria-label="Volumen semanal por músculo" className={cn("rounded-2xl border border-border bg-surface p-4", className)}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">Volumen semanal por músculo</h2>
        <p className="text-sm text-muted">
          Series por semana · hasta {VOLUME_RULE.suboptimalMax} subóptimo · {VOLUME_RULE.suboptimalMax + 1}–{VOLUME_RULE.optimalMax} óptimo ·{" "}
          {VOLUME_RULE.optimalMax + 1}+ excesivo
        </p>
      </div>
      <p className="mb-3 text-[15px]" role="status">
        {needs.length === 0
          ? "La rutina es óptima: todos los músculos tienen entre 6 y 20 series."
          : `No es óptima todavía: ${needs.map((r) => `${r.label} (${r.state === "sub" ? "faltan" : "sobran"})`).join(", ")}.`}
      </p>
      {missingSets > 0 && (
        <p className="mb-3 text-sm font-semibold">
          ⚠︎ {missingSets} {missingSets === 1 ? "ejercicio no tiene" : "ejercicios no tienen"} series: no cuentan hasta que se las pongás.
        </p>
      )}
      <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((r) => (
          <li key={r.muscle} className="flex items-baseline justify-between gap-3 border-b border-border py-1.5 text-[15px]">
            <span>{r.label}</span>
            <span className={cn("tabular-nums", r.state !== "ok" && "font-semibold")}>
              {r.sets} · <span aria-hidden="true">{STATE[r.state].icon}</span> {STATE[r.state].text}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
