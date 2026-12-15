"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Clock } from "lucide-react";
import { toast } from "sonner";

import { clockSelfAction } from "@/app/escritorio/desk-actions";
import { cn } from "@/lib/utils";

const timeCR = (ts: string) =>
  new Intl.DateTimeFormat("es-CR", { timeZone: "America/Costa_Rica", hour: "numeric", minute: "2-digit" }).format(new Date(ts));

/**
 * "Tu jornada": the acting employee marks their own entry or exit, already
 * identified by the PIN that opened the desk. Someone in two sedes of this
 * desk picks one when entering.
 */
export function ClockCard({
  openSince,
  openSede,
  sedes,
}: {
  /** Clock-in time of the open entry, or null when out. */
  openSince: string | null;
  openSede: string | null;
  sedes: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [ask, setAsk] = useState<string[] | null>(null);
  const name = (id: string) => sedes.find((s) => s.id === id)?.name ?? id;

  const mark = (sedeId?: string) =>
    start(async () => {
      const res = await clockSelfAction(sedeId);
      if (!res.ok) {
        if (res.sedes) return setAsk(res.sedes);
        return void toast.error(res.error);
      }
      setAsk(null);
      toast.success(res.action === "in" ? `Entrada marcada a las ${timeCR(res.at)}.` : `Salida marcada a las ${timeCR(res.at)}.`);
      router.refresh();
    });

  const button = "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full px-5 text-sm font-semibold disabled:opacity-60";

  return (
    <section
      aria-label="Tu jornada"
      className="mb-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-surface px-5 py-4"
    >
      <div className="flex items-center gap-3">
        <span
          className={cn(
            "inline-flex size-10 items-center justify-center rounded-full",
            openSince ? "bg-verde-profundo text-lima-claro" : "bg-surface-hover text-muted",
          )}
        >
          <Clock size={18} aria-hidden="true" />
        </span>
        <div>
          <p className="text-[17px] font-semibold">Tu jornada</p>
          <p className="text-sm text-muted" role="status">
            {openSince
              ? `Entrada marcada a las ${timeCR(openSince)}${openSede ? ` en ${name(openSede)}` : ""}.`
              : "No has marcado entrada."}
          </p>
        </div>
      </div>
      {ask ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm">¿En cuál sede estás?</span>
          {ask.map((id) => (
            <button key={id} type="button" disabled={pending} onClick={() => mark(id)} className={cn(button, "bg-verde-profundo text-crema-claro")}>
              {name(id)}
            </button>
          ))}
          <button type="button" onClick={() => setAsk(null)} className="cursor-pointer text-sm font-semibold underline underline-offset-2">
            Cancelar
          </button>
        </div>
      ) : (
        <button
          type="button"
          disabled={pending}
          onClick={() => mark()}
          className={cn(
            button,
            openSince ? "border border-border-strong hover:bg-surface-hover" : "bg-verde-profundo text-crema-claro",
          )}
        >
          {pending ? "Marcando…" : openSince ? "Marcar salida" : "Marcar entrada"}
        </button>
      )}
    </section>
  );
}
