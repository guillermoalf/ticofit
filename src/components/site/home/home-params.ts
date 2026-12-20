"use client";

import { usePathname, useSearchParams } from "next/navigation";

import { landing, type SedeId } from "@/content/landing";

const { sedes, horario } = landing.home;

/**
 * Home page state kept in the URL: `?sede=` (shared by the hero card and the
 * schedule) and `?servicio=` (the schedule's class chip, one of that sede's
 * `horario.servicios`). Updates use history.replaceState, which Next syncs
 * into useSearchParams without a navigation.
 */
export function useHomeParams() {
  const params = useSearchParams();
  const pathname = usePathname();

  const rawSede = params.get("sede");
  const sede: SedeId = rawSede === "cafe" || rawSede === "bellavista" ? rawSede : sedes.porDefecto;
  const lista = horario.servicios[sede];
  const rawServicio = params.get("servicio");
  const servicio = lista.find((s) => s.id === rawServicio)?.id ?? lista[0]?.id ?? "";

  const set = (updates: Partial<Record<"sede" | "servicio", string | null>>) => {
    const q = new URLSearchParams(params.toString());
    // A new sede starts on its own first service.
    if (updates.sede && updates.sede !== sede && !("servicio" in updates)) q.delete("servicio");
    for (const [key, value] of Object.entries(updates)) {
      if (value) q.set(key, value);
      else q.delete(key);
    }
    const qs = q.toString();
    window.history.replaceState(null, "", `${pathname}${qs ? `?${qs}` : ""}${window.location.hash}`);
  };

  return { sede, servicio, rawServicio, set };
}
