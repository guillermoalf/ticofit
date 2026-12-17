import { formatDate } from "@/lib/clients/body";
import { routineValidity, type Routine } from "@/lib/routines/library";
import { cn } from "@/lib/utils";

/** "Vigente hasta…" / "Vence…" / "Venció…", worded for staff or for the client. */
export function ValidityNote({
  routine,
  today,
  audience,
}: {
  routine: Routine;
  today: string;
  audience: "staff" | "client";
}) {
  const v = routineValidity(routine, today);
  if (!v) return null;
  const text =
    v.state === "expired"
      ? audience === "staff"
        ? `Venció el ${formatDate(v.ends)}: toca renovarla.`
        : `Tu rutina venció el ${formatDate(v.ends)}. Pedile a tu coach la siguiente.`
      : v.state === "soon"
        ? `Vence el ${formatDate(v.ends)} (${v.daysLeft === 0 ? "hoy" : v.daysLeft === 1 ? "mañana" : `en ${v.daysLeft} días`}).`
        : `Vigente hasta el ${formatDate(v.ends)}.`;
  return (
    <p
      className={cn(
        "text-[15px]",
        v.state === "ok" ? "text-muted" : "font-semibold text-ink",
      )}
    >
      {v.state !== "ok" && <span aria-hidden>⚠︎ </span>}
      {text}
    </p>
  );
}
