import type { Metadata } from "next";
import Image from "next/image";

import { NumaLogo } from "@/components/brand/numa-logo";
import { ShakesStrip } from "@/components/site/numa/shakes-strip";
import { PillLink } from "@/components/site/pill-link";
import { SiteFooter } from "@/components/site/site-footer";
import { landing } from "@/content/landing";
import { cn } from "@/lib/utils";

const { hero, shakes, brunch, tostadas, sandwiches, ensaladas, jugos, cierre } = landing.numa;

export const metadata: Metadata = {
  title: landing.meta.numa.title,
  description: landing.meta.numa.description,
};

/** The bar's awning: wide stripes on the field, one scallop per stripe below it. */
const STRIPE = "color-mix(in srgb, var(--tf-lima-claro) 9%, var(--tf-verde-profundo))";
const STRIPES = {
  backgroundImage: `repeating-linear-gradient(90deg, var(--tf-verde-profundo) 0 80px, ${STRIPE} 80px 160px)`,
};
const scallop = (color: string) => `radial-gradient(circle at 40px 0, ${color} 39.5px, transparent 40px)`;
const SCALLOPS = {
  backgroundImage: `${scallop("var(--tf-verde-profundo)")}, ${scallop(STRIPE)}`,
  backgroundSize: "160px 40px",
  backgroundPosition: "0 0, 80px 0",
  backgroundRepeat: "repeat-x",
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
      <section className="relative z-10 text-crema-claro" style={STRIPES}>
        {/* Desktop: logo, shake and awning all fit in the first screen, so sizes follow its height (--alto). */}
        <div className="relative px-5 pt-[104px] lg:h-(--alto) lg:px-10 lg:pt-[112px] lg:[--alto:max(520px,min(100svh-40px,64vw))]">
          <h1>
            <NumaLogo className="mx-auto h-auto w-full lg:w-[min(100%,var(--alto)*1.5)]" title={hero.titulo} />
          </h1>
          <Image
            unoptimized
            src={hero.img.src}
            alt={hero.img.alt}
            width={2200}
            height={1835}
            priority
            className="relative z-10 mx-auto -mt-[7vw] -mb-10 h-auto w-full max-w-[560px] lg:absolute lg:-bottom-5 lg:left-1/2 lg:m-0 lg:w-[min(50vw,var(--alto)*0.78)] lg:max-w-none lg:-translate-x-1/2"
          />
          <div className="flex items-end justify-between gap-6 pt-16 pb-12 lg:absolute lg:inset-x-10 lg:bottom-0 lg:pt-0 lg:pb-14">
            <div>
              <p className="font-tf-serif text-[26px] leading-tight lg:max-w-[calc(25vw-50px)] lg:text-[28px] xl:text-[34px]">{hero.tagline}</p>
              <PillLink href={hero.cta.href} variant="lima" className="mt-5 min-h-[50px] px-8 text-[15px]">
                {hero.cta.label}
              </PillLink>
            </div>
            <p className="text-right text-[15px] leading-snug">
              {hero.lugar}
              <br />
              <span className="text-lima-claro">{hero.estado}</span>
            </p>
          </div>
        </div>
        <div aria-hidden="true" className="absolute inset-x-0 top-full h-10" style={SCALLOPS} />
      </section>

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

      <section className="px-5 py-20 text-crema-claro lg:px-10 lg:py-28" style={STRIPES}>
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
