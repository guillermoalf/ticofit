import type { Metadata } from "next";
import Image from "next/image";

import { NumaLogo } from "@/components/brand/numa-logo";
import { NumaHero } from "@/components/site/numa/numa-hero";
import { ShakesStrip } from "@/components/site/numa/shakes-strip";
import { FONDOS, toldo } from "@/components/site/numa/toldo";
import { PillLink } from "@/components/site/pill-link";
import { SiteFooter } from "@/components/site/site-footer";
import { landing } from "@/content/landing";
import { cn } from "@/lib/utils";

const { shakes, brunch, tostadas, sandwiches, ensaladas, jugos, cierre } = landing.numa;

export const metadata: Metadata = {
  title: landing.meta.numa.title,
  description: landing.meta.numa.description,
};

/** Fine square grid behind the food, as on graph paper. */
const GRID = "bg-[linear-gradient(currentColor_1px,transparent_1px),linear-gradient(90deg,currentColor_1px,transparent_1px)] bg-[size:56px_56px]";

const TITULO = "font-tf-serif text-[15vw] leading-[0.95] font-normal lg:text-[8vw]";

const CATEGORIAS = [
  { id: shakes.id, nombre: shakes.nombre, img: shakes.fotos[1], cls: "absolute bottom-0 left-1/2 h-[128%] w-auto -translate-x-1/2" },
  { id: brunch.id, nombre: brunch.nombre, img: brunch.platos[0].img, cls: "w-[118%]" },
  { id: tostadas.id, nombre: tostadas.nombre, img: "/numa/tostada-recorte.webp", cls: "w-[112%]" },
  { id: sandwiches.id, nombre: sandwiches.nombre, img: sandwiches.platos[1].img, cls: "w-[118%]" },
  { id: ensaladas.id, nombre: ensaladas.nombre, img: ensaladas.platos[1].img, cls: "w-[118%]" },
  { id: jugos.id, nombre: jugos.nombre, img: jugos.adorno, cls: "w-[108%]" },
];

const BLOBS = [
  "58% 42% 38% 62% / 52% 58% 42% 48%",
  "42% 58% 60% 40% / 55% 42% 58% 45%",
  "62% 38% 52% 48% / 44% 56% 44% 56%",
  "46% 54% 40% 60% / 60% 44% 56% 40%",
  "54% 46% 60% 40% / 46% 60% 40% 54%",
];

export default function NumaPage() {
  return (
    <>
      <NumaHero />

      <nav id="menu" aria-label="Menú" className="scroll-mt-4 px-5 pt-32 pb-20 lg:px-10 lg:pt-44 lg:pb-28">
        <ul className="grid grid-cols-2 gap-x-5 gap-y-14 sm:grid-cols-3 lg:grid-cols-6">
          {CATEGORIAS.map((c, i) => (
            <li key={c.id}>
              <a href={`#${c.id}`} className="group block text-center text-verde-profundo no-underline">
                <span
                  className={cn(
                    "relative mx-auto flex aspect-square w-[82%] items-center justify-center rounded-full",
                    i % 2 ? "bg-verde-profundo" : "bg-lima-claro",
                  )}
                >
                  <Image
                    unoptimized
                    src={c.img}
                    alt=""
                    width={600}
                    height={600}
                    className={cn("h-auto max-w-none transition-[scale] duration-300 group-hover:scale-105", c.cls)}
                  />
                </span>
                <span className="mt-6 block font-tf-serif text-[24px] leading-tight">{c.nombre}</span>
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <section id={shakes.id} className="overflow-hidden bg-lima-claro pt-16 pb-16 text-verde-profundo lg:pt-20 lg:pb-20">
        <h2 className="px-5 text-center font-tf-serif text-[21vw] leading-[0.85] font-normal whitespace-nowrap lg:px-10 lg:text-[14vw]">
          {shakes.titulo} <span className="block italic lg:inline">{shakes.tituloItalico}</span>
        </h2>
        <ShakesStrip fotos={shakes.fotos} alt={shakes.alt} anterior={shakes.anterior} siguiente={shakes.siguiente} />
      </section>

      <section id={brunch.id} className="px-5 py-20 lg:px-10 lg:py-28">
        <h2 className={TITULO}>{brunch.nombre}</h2>
        <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:mt-14 lg:grid-cols-6 lg:gap-5">
          {brunch.platos.map((p, i) => {
            const oscuro = i === 0 || i === 3;
            return (
              <li
                key={p.nombre}
                className={cn(
                  "relative flex h-[400px] flex-col overflow-hidden rounded-[32px] lg:h-[500px]",
                  i < 2 ? "lg:col-span-3" : "lg:col-span-2",
                  i === 0 && "sm:col-span-2",
                  oscuro ? "bg-verde-profundo text-crema-claro" : "bg-lima-claro text-verde-profundo",
                )}
              >
                <span aria-hidden="true" className={cn("absolute inset-0 opacity-10", GRID)} />
                <h3 className="relative max-w-[15ch] p-7 font-tf-serif text-[30px] leading-[1.05] font-normal lg:p-8 lg:text-[36px]">{p.nombre}</h3>
                <div className={cn("relative min-h-0 flex-1", i === 1 && "lg:absolute lg:inset-0")}>
                  <Image
                    unoptimized
                    src={p.img}
                    alt={p.nombre}
                    fill
                    className={cn("object-contain", i === 1 ? "object-bottom px-5 pb-6 lg:object-right lg:p-8" : "object-bottom px-5 pb-6")}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section id={tostadas.id} className="bg-verde-profundo px-5 py-20 text-crema-claro lg:px-10 lg:py-28">
        {/* Desktop: a plate and its name always fit in one screen. */}
        <div className="mx-auto lg:max-w-[min(1240px,135svh)]">
          <h2 className={cn(TITULO, "text-right text-lima-claro")}>{tostadas.nombre}</h2>
          <ul className="mt-10 grid grid-cols-2 gap-x-5 gap-y-10 lg:mt-2 lg:grid-cols-6 lg:gap-x-10 lg:gap-y-6">
            {tostadas.platos.map((p, i) => (
              <li
                key={p.nombre}
                className={cn(
                  i === 0 && "col-span-2",
                  i > 0 && i % 2 === 0 && "mt-10",
                  i === 0 && "lg:col-span-3 lg:-mt-24",
                  i === 1 && "lg:col-span-3 lg:mt-16",
                  i > 1 && "lg:col-span-2",
                  i === 2 && "lg:mt-0",
                  i === 3 && "lg:mt-20",
                  i === 4 && "lg:mt-4",
                )}
              >
                <div className="relative aspect-[5/4] overflow-hidden" style={{ borderRadius: BLOBS[i] }}>
                  <Image unoptimized src={p.img} alt={p.nombre} fill className={cn("object-cover", i === 4 && "origin-[30%_60%] scale-125")} />
                </div>
                <h3 className="mt-5 text-center font-tf-serif text-[24px] leading-tight font-normal lg:text-[32px]">{p.nombre}</h3>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section id={sandwiches.id} className="px-5 py-20 lg:px-10 lg:py-28">
        <h2 className={cn(TITULO, "text-center")}>{sandwiches.nombre}</h2>
        <ul className="mt-14 grid gap-16 sm:grid-cols-3 sm:gap-6 lg:mt-20 lg:gap-14">
          {sandwiches.platos.map((p, i) => (
            <li key={p.nombre} className="text-center">
              <div
                className={cn(
                  "relative mx-auto flex aspect-square w-[78%] items-center justify-center rounded-full",
                  i === 1 ? "bg-verde-profundo" : "bg-lima-claro",
                )}
              >
                <Image unoptimized src={p.img} alt={p.nombre} width={1200} height={820} className="h-auto w-[122%] max-w-none" />
              </div>
              <h3 className="mt-7 font-tf-serif text-[30px] leading-tight font-normal lg:text-[36px]">{p.nombre}</h3>
            </li>
          ))}
        </ul>
      </section>

      <section id={ensaladas.id} aria-label={ensaladas.nombre} className="grid lg:grid-cols-2">
        {ensaladas.platos.map((p, i) => (
          <div
            key={p.nombre}
            className={cn(
              "overflow-hidden pt-16 lg:pt-24",
              i ? "bg-celeste text-verde-profundo" : "bg-lima-claro text-verde-profundo",
            )}
          >
            <h2 className="px-5 text-center font-tf-serif text-[44px] leading-[0.95] font-normal lg:text-[5vw]">{p.nombre}</h2>
            <Image unoptimized src={p.img} alt={p.nombre} width={1600} height={800} className="mx-auto mt-10 mb-14 h-auto w-full px-5 lg:mb-20 lg:px-10" />
          </div>
        ))}
      </section>

      <section id={jugos.id} className="relative overflow-hidden bg-crema-claro px-5 py-20 lg:px-10 lg:py-28">
        <h2 className={TITULO}>
          {jugos.titulo} <span className="italic">{jugos.tituloItalico}</span>
        </h2>
        <div className="mt-12 grid items-center gap-14 lg:mt-16 lg:grid-cols-[5fr_7fr] lg:gap-20">
          <Image
            unoptimized
            src={jugos.img.src}
            alt={jugos.img.alt}
            width={1792}
            height={2304}
            className="mx-auto h-auto w-full max-w-[600px] rounded-[32px]"
          />
          <ul>
            {jugos.lista.map((j) => (
              <li key={j.nombre} className="border-t border-linea-tag py-7 first:border-t-0 first:pt-0">
                <h3 className="font-tf-serif text-[34px] leading-none font-normal lg:text-[46px]">{j.nombre}</h3>
                <ul className="mt-4 flex flex-wrap gap-2">
                  {j.ingredientes.map((x) => (
                    <li key={x} className="rounded-full border border-verde-profundo px-4 py-1.5 text-[15px]">
                      {x}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="px-5 py-20 text-crema-claro lg:px-10 lg:py-28" style={toldo(FONDOS.verde).rayas}>
        <NumaLogo className="h-auto w-full" />
        <div className="mt-12 text-center lg:mt-16">
          <PillLink href={cierre.cta.href} variant="lima" className="min-h-[52px] px-9 text-[16px]">
            {cierre.cta.label}
          </PillLink>
        </div>
      </section>

      <SiteFooter />
    </>
  );
}
