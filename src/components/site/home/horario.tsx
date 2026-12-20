"use client";

import { useEffect, useState } from "react";

import { landing, type SedeId } from "@/content/landing";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { PillLink } from "../pill-link";
import { useHomeParams } from "./home-params";
import { SedeUbicacion } from "./ubicacion";

const { horario } = landing.home;
const TZ = "America/Costa_Rica";
const DIAS = 7;

/** One row of `public_schedule()`: never the aforo, only the spots left. */
type Clase = { starts_at: string; discipline_slug: string; discipline_name: string; coach_name: string | null; spots_left: number };

/** YYYY-MM-DD of a moment in Costa Rica. */
const diaCR = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);

/**
 * Public schedule for the sede picked under the hero (`?sede=`). Open gym is
 * never booked; ticofit geroma also shows its hours and prices. Each sede then
 * shows the next 7 days of what is booked there, one service at a time
 * (`?servicio=`). Dates are computed after mount
 * in Costa Rica time, so the statically built page never shows a stale "Hoy".
 */
export function Horario() {
  const { sede } = useHomeParams();

  return (
    <div>
      {sede === "bellavista" && <Bellavista />}
      <Clases key={sede} sede={sede} />

      <SedeUbicacion sede={sede} />
    </div>
  );
}

function Bellavista() {
  const b = horario.bellavista;
  const { openGym, personal } = landing.membresias.bellavista;
  const { ivaMes } = landing.membresias;
  const card = "rounded-2xl bg-crema-claro p-7";
  const kicker = "mb-4 text-[12px] font-semibold tracking-[1.8px] text-salvia uppercase";

  return (
    <div className="grid gap-[18px] lg:grid-cols-[1.2fr_1fr_1fr]">
      <div className="flex flex-col pr-4 lg:pt-2">
        <h3 className="font-tf-serif text-[32px] leading-[1.08] font-normal md:text-[36px]">{b.titulo}</h3>
        <p className="mt-4 max-w-[460px] text-[16px] leading-[1.65] text-musgo">{b.texto}</p>
        <dl className="mt-6">
          <dt className={kicker.replace("mb-4", "mb-2")}>{b.horarioTitulo}</dt>
          {b.horario.map((h) => (
            <dd key={h.dias} className="flex flex-wrap justify-between gap-x-6 border-t border-linea py-2.5 text-[15px]">
              <span>{h.dias}</span>
              <span className="tabular-nums">{h.horas}</span>
            </dd>
          ))}
        </dl>
        <PillLink href={b.cta.href} variant="verde" className="mt-6 min-h-12 self-start px-7 text-[14px] font-semibold">
          {b.cta.label}
        </PillLink>
      </div>

      <div className={card}>
        <p className={kicker}>{b.membresiaTitulo}</p>
        <p className="text-[17px] font-semibold">{openGym.nombre}</p>
        <p className="mt-2 font-tf-serif text-[44px] leading-none">
          {openGym.precio} <span className="font-tf-sans text-[13px] text-musgo">{ivaMes}</span>
        </p>
      </div>

      <div className={card}>
        <p className={kicker}>{b.personalTitulo}</p>
        <p className="text-[14px] leading-[1.55] text-musgo">{b.personalTexto}</p>
        <ul className="mt-4">
          {personal.paquetes.map((p) => (
            <li key={p.label} className="flex items-baseline justify-between gap-4 border-t border-linea py-2.5">
              <span className="text-[15px]">{p.label}</span>
              <span>
                <span className="font-tf-serif text-[24px]">{p.precio}</span>{" "}
                <span className="text-[12px] text-musgo">{b.porSesion}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** "7:00" → "7:00 AM", Costa Rica time. */
const horaFila = (ts: string) =>
  new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" }).format(new Date(ts));
/** 0 = Sunday … 6 = Saturday, Costa Rica time. */
const diaSemana = (ts: string) =>
  ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(
    new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "short" }).format(new Date(ts)),
  );
const NOMBRES = ["DOM", "LUN", "MAR", "MIÉ", "JUE", "VIE", "SÁB"];

/**
 * The sede's week as a grid: days across, start times down, every class the
 * system has scheduled in the next 7 days in its cell.
 */
function Clases({ sede }: { sede: SedeId }) {
  const [clases, setClases] = useState<Clase[] | null>(null);
  const [fallo, setFallo] = useState(false);

  useEffect(() => {
    createClient()
      .rpc("public_schedule", { p_sede_id: sede, p_from: diaCR(new Date()), p_days: DIAS })
      .then(({ data, error }) => {
        if (error) setFallo(true);
        else setClases((data ?? []) as Clase[]);
      });
  }, [sede]);

  const lista = clases ?? [];
  const dias = [1, 2, 3, 4, 5, 6, ...(lista.some((c) => diaSemana(c.starts_at) === 0) ? [0] : [])];
  // Rows sorted by time of day, not by date.
  const minutos = (ts: string) => {
    const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(new Date(ts)).split(":");
    return Number(h) * 60 + Number(m);
  };
  const filas = [...new Map(lista.map((c) => [horaFila(c.starts_at), minutos(c.starts_at)])).entries()].sort((x, y) => x[1] - y[1]);
  const celda = (dia: number, hora: string) =>
    lista.filter((c) => diaSemana(c.starts_at) === dia && horaFila(c.starts_at) === hora);

  return (
    <>
      <p className={cn("mb-6 text-[15px] text-musgo", sede === "bellavista" && "mt-12")}>{horario.sinReserva}</p>
      {fallo || (clases && filas.length === 0) ? (
        <div className="rounded-2xl border border-dashed border-linea-tag px-6 py-12 text-center">
          <p className="font-tf-serif text-[28px] leading-tight">{fallo ? horario.vacio.error : horario.vacio.semana}</p>
        </div>
      ) : (
        <div className="rounded-3xl bg-verde-profundo p-4 text-crema-claro sm:p-8">
          <div className="overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <table className="w-full min-w-[640px] table-fixed border-collapse">
              <thead>
                <tr className="bg-lima-claro text-verde-profundo">
                  <th scope="col" className="sticky left-0 z-10 w-[72px] rounded-tl-xl bg-lima-claro py-2.5">
                    <span className="sr-only">{horario.columnas.hora}</span>
                  </th>
                  {dias.map((d, i) => (
                    <th
                      key={d}
                      scope="col"
                      className={cn("py-2.5 text-[13px] font-semibold tracking-[1.6px]", i === dias.length - 1 && "rounded-tr-xl")}
                    >
                      {NOMBRES[d]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {!clases && (
                  <tr>
                    <td colSpan={dias.length + 1} className="py-12 text-center text-[15px] text-crema-claro/70">
                      {horario.cargando}
                    </td>
                  </tr>
                )}
                {filas.map(([hora]) => (
                  <tr key={hora} className="border-b border-crema-claro/15 last:border-b-0">
                    <th scope="row" className="sticky left-0 z-10 border-r border-crema-claro/15 bg-verde-profundo py-4 pr-2 text-center align-middle">
                      <span className="block font-tf-serif text-[20px] leading-none text-lima-claro">{hora.split(" ")[0]}</span>
                      <span className="mt-1 block text-[11px] font-semibold tracking-[1.4px] text-lima-claro/80">{hora.split(" ")[1]}</span>
                    </th>
                    {dias.map((d) => (
                      <td key={d} className="border-r border-crema-claro/15 px-1.5 py-3 text-center align-middle last:border-r-0">
                        <div className="flex flex-col items-center gap-2.5">
                          {celda(d, hora).map((c, i) => (
                            <div
                              key={c.starts_at + c.discipline_slug}
                              className={cn("flex w-full flex-col items-center gap-1", i > 0 && "border-t border-dashed border-crema-claro/30 pt-2.5")}
                            >
                              <span
                                className={cn(
                                  "rounded-full px-2.5 py-0.5 text-[12px] leading-tight font-semibold",
                                  c.spots_left > 0 ? "bg-lima-claro text-verde-profundo" : "border border-crema-claro/40 text-crema-claro/70",
                                )}
                              >
                                {c.discipline_name}
                              </span>
                              {c.coach_name && <span className="text-[11px] text-crema-claro/75">{c.coach_name}</span>}
                              {c.spots_left <= 0 && <span className="text-[11px] text-crema-claro/60">{horario.lleno}</span>}
                            </div>
                          ))}
                        </div>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-6 flex justify-center">
            <PillLink href={horario.reservar.href} variant="lima" className="min-h-12 px-8 text-[14px] font-semibold">
              {horario.reservar.label}
            </PillLink>
          </div>
        </div>
      )}
    </>
  );
}
