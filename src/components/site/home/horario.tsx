"use client";

import { useEffect, useState } from "react";

import { landing, type SedeId } from "@/content/landing";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { WeekCalendar, mondayOf, type WeekClass } from "@/components/schedule/week-calendar";
import { PillLink } from "../pill-link";
import { useHomeParams } from "./home-params";
import { SedeUbicacion } from "./ubicacion";

const { horario } = landing.home;
const TZ = "America/Costa_Rica";
/** YYYY-MM-DD of a moment in Costa Rica. */
const diaCR = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);

/**
 * Public schedule for the sede picked under the hero (`?sede=`). ticofit
 * geroma also shows its hours and prices. Dates are computed after mount in
 * Costa Rica time, so the statically built page never shows a stale week.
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

/**
 * This week's classes (only this one: the portal browses the others). A
 * class opens its booking page in the portal; login comes first if needed.
 */
function Clases({ sede }: { sede: SedeId }) {
  const [monday, setMonday] = useState<string | null>(null);
  const [clases, setClases] = useState<WeekClass[] | null>(null);
  const [fallo, setFallo] = useState(false);

  useEffect(() => {
    const m = mondayOf(diaCR(new Date()));
    setMonday(m);
    createClient()
      .rpc("public_week", { p_sede_id: sede, p_monday: m })
      .then(({ data, error }) => {
        if (error) setFallo(true);
        else setClases((data ?? []) as WeekClass[]);
      });
  }, [sede]);

  if (!monday) return null;
  return (
    <div className={cn(sede === "bellavista" && "mt-12")}>
      <WeekCalendar
        monday={monday}
        classes={fallo ? [] : clases}
        href={(c) => (c.spots_left > 0 ? `/portal/clases/clase/${c.class_id}` : null)}
        labels={{ hora: horario.columnas.hora, cargando: horario.cargando, vacio: fallo ? horario.vacio.error : horario.vacio.semana, lleno: horario.lleno }}
      />
    </div>
  );
}
