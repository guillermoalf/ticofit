"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

import { NumaLogo } from "@/components/brand/numa-logo";
import { setHeaderTone } from "@/components/site/header-tone";
import { PillLink } from "@/components/site/pill-link";
import { landing } from "@/content/landing";
import { cn } from "@/lib/utils";

import { createGlass, VUELTA } from "./glass-spin";
import { FONDOS, toldo } from "./toldo";

const { hero } = landing.numa;
const BATIDOS = hero.batidos;

const fondoDe = (i: number) => FONDOS[BATIDOS[i].fondo as keyof typeof FONDOS];

const PAUSA = 4200;
const CAMBIO = 1900;
const RAD = Math.PI / 180;
const suave = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const frena = (t: number) => 1 - (1 - t) ** 2.2;

/** Where a fruit sits when the whole ring is turned by `orbita` radians. */
function lugar(f: (typeof BATIDOS)[number]["frutas"][number], k: number, orbita: number, t: number) {
  const a = f.a * RAD + orbita;
  const fondo = (1 - Math.cos(a)) / 2; // 0 in front, 1 behind
  const sube = Math.sin(t / 1300 + k * 1.9) * 0.014;
  const gira = f.giro + Math.sin(t / 1700 + k * 2.3) * 5 + (orbita / Math.PI) * (k % 2 ? 180 : -180);
  return {
    transform: `translate(-50%, -50%) translate(calc(var(--h) * var(--ex) * ${(Math.sin(a) * f.r).toFixed(4)}), calc(var(--h) * ${sube.toFixed(4)})) rotate(${gira.toFixed(2)}deg) scale(${(1.08 - fondo * 0.26).toFixed(3)})`,
    zIndex: fondo > 0.5 ? 5 : 20,
  };
}

/** One shake at a time: the next one's colour wipes across while glass and fruit turn. */
export function NumaHero() {
  const [activo, setActivo] = useState(0);
  const [claro, setClaro] = useState(false);
  const seccion = useRef<HTMLElement>(null);
  const ir = useRef<(i: number, dir?: 1 | -1) => void>(() => {});

  useEffect(() => {
    const root = seccion.current;
    if (!root) return;
    const quieto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const paneles = [...root.querySelectorAll<HTMLElement>("[data-panel]")];
    const frutas = paneles.map((p) => [...p.querySelectorAll<HTMLElement>("[data-fruta]")]);
    const vasos = paneles.map((p) => p.querySelector<HTMLElement>("[data-vaso]"));
    const pintar: (((rot: number) => void) | null)[] = paneles.map(() => null);

    let vivo = true;
    let actual = 0;
    let cambio: { a: number; dir: 1 | -1; desde: number } | null = null;
    let ultimo = performance.now();
    let automatico = !quieto;
    let visible = true;
    let frame = 0;

    paneles.forEach((p, i) => {
      const canvas = p.querySelector("canvas");
      const img = p.querySelector<HTMLImageElement>("[data-vaso] img");
      if (quieto || !canvas || !img) return;
      img
        .decode()
        .then(() => {
          if (!vivo) return;
          const pinta = createGlass(canvas, img);
          if (!pinta) return;
          pinta(0);
          pintar[i] = pinta;
          canvas.style.display = "block";
          img.style.opacity = "0";
        })
        .catch(() => {}); // the photo stays as it is
    });

    const colocar = (i: number, t: number, giro: number) => {
      pintar[i]?.(giro * VUELTA);
      const vaso = vasos[i];
      if (vaso) vaso.style.transform = `rotate(${(Math.sin(t / 1900) * 1.2 + Math.sin(giro * Math.PI) * 5).toFixed(2)}deg)`;
      frutas[i].forEach((el, k) => Object.assign(el.style, lugar(BATIDOS[i].frutas[k], k, giro * 2 * Math.PI, t)));
    };

    const mostrar = (i: number) => {
      paneles.forEach((p, j) => {
        p.style.visibility = j === i ? "visible" : "hidden";
        p.style.clipPath = "inset(0 0 -40px 0)";
        p.style.zIndex = "0";
      });
    };

    const tono = (parte: "logo" | "nav", i: number) => setHeaderTone(parte, fondoDe(i).claro ? "claro" : "oscuro");

    ir.current = (i, dir) => {
      if (cambio || i === actual) return;
      const sentido = dir ?? (i > actual ? 1 : -1);
      setActivo(i);
      if (quieto) {
        actual = i;
        mostrar(i);
        tono("logo", i);
        tono("nav", i);
        setClaro(fondoDe(i).claro);
        return;
      }
      if (dir === undefined) automatico = false;
      cambio = { a: i, dir: sentido, desde: performance.now() };
      paneles[i].style.visibility = "visible";
      paneles[i].style.zIndex = "1";
    };

    const cuadro = (t: number) => {
      frame = requestAnimationFrame(cuadro);
      if (!visible) {
        ultimo = t;
        return;
      }
      if (!cambio) {
        colocar(actual, t, 0);
        if (automatico && t - ultimo > PAUSA) ir.current((actual + 1) % BATIDOS.length, 1);
        return;
      }
      const { a, dir, desde } = cambio;
      const p = Math.min(Math.max((t - desde) / CAMBIO, 0), 1);
      const tapa = suave(Math.min(p / 0.62, 1));
      const resto = `${((1 - tapa) * 100).toFixed(3)}%`;
      paneles[a].style.clipPath = dir === 1 ? `inset(0 0 -40px ${resto})` : `inset(0 ${resto} -40px 0)`;
      colocar(actual, t, dir * 0.9 * p * p);
      colocar(a, t, dir * (frena(p) - 1));
      // Logo (left), menu and numbers (right) change as the colour passes each of them.
      const paso = (x: number) => tapa > (dir === 1 ? 1 - x : x);
      if (paso(0.1)) tono("logo", a);
      if (paso(0.77)) tono("nav", a);
      if (paso(0.92)) setClaro(fondoDe(a).claro);
      if (p === 1) {
        actual = a;
        cambio = null;
        ultimo = t;
        mostrar(a);
      }
    };

    const ojo = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    ojo.observe(root);

    let x0 = 0;
    let y0 = 0;
    const baja = (e: TouchEvent) => ({ clientX: x0, clientY: y0 } = e.touches[0]);
    const sube = (e: TouchEvent) => {
      const dx = e.changedTouches[0].clientX - x0;
      const dy = e.changedTouches[0].clientY - y0;
      if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
      automatico = false;
      const dir = dx < 0 ? 1 : -1;
      ir.current((actual + dir + BATIDOS.length) % BATIDOS.length, dir);
    };
    root.addEventListener("touchstart", baja, { passive: true });
    root.addEventListener("touchend", sube, { passive: true });

    mostrar(0);
    if (!quieto) frame = requestAnimationFrame(cuadro);
    return () => {
      vivo = false;
      cancelAnimationFrame(frame);
      ojo.disconnect();
      root.removeEventListener("touchstart", baja);
      root.removeEventListener("touchend", sube);
      setHeaderTone("logo", null);
      setHeaderTone("nav", null);
    };
  }, []);

  return (
    // Desktop: logo, shake and awning all fit in the first screen, so sizes follow its height (--alto).
    <section
      ref={seccion}
      className="relative z-10 grid [--ex:0.78] [--h:min(92vw,470px)] lg:[--alto:max(520px,min(100svh-40px,64vw))] lg:[--ex:1.12] lg:[--h:calc(var(--alto)*0.8)]"
    >
      <h1 className="sr-only">{hero.titulo}</h1>
      {BATIDOS.map((b, i) => {
        const fondo = fondoDe(i);
        const { rayas, ondas } = toldo(fondo);
        return (
          <div
            key={b.src}
            data-panel
            inert={i !== activo}
            className={cn(
              "relative min-w-0 px-5 pt-[104px] [clip-path:inset(0_0_-40px_0)] [grid-area:1/1] lg:h-(--alto) lg:px-10 lg:pt-[112px]",
              fondo.claro ? "text-verde-profundo" : "text-crema-claro",
              i > 0 && "invisible",
            )}
            style={rayas}
          >
            <NumaLogo className="mx-auto h-auto w-full lg:w-[min(100%,var(--alto)*1.5)]" />
            <div className="relative z-10 -mt-[9vw] -mb-10 h-(--h) lg:absolute lg:inset-x-0 lg:-bottom-5 lg:m-0">
              <div
                data-vaso
                className="absolute inset-y-0 left-1/2 z-10 -ml-[calc(var(--h)*0.35714)] aspect-[5/7] origin-[50%_85%]"
              >
                <Image unoptimized src={b.src} alt={b.alt} width={1000} height={1400} priority={i === 0} loading={i ? "eager" : undefined} className="size-full" />
                <canvas aria-hidden="true" width={1000} height={1400} className="absolute inset-0 hidden size-full" />
              </div>
              {b.frutas.map((f, k) => (
                <Image
                  key={k}
                  data-fruta
                  unoptimized
                  src={f.src}
                  alt=""
                  width={390}
                  height={390}
                  loading="eager"
                  className="absolute left-1/2 h-auto max-w-none will-change-transform"
                  style={{ top: `${f.y * 100}%`, width: `calc(var(--h) * ${f.t})`, ...lugar(f, k, 0, 0) }}
                />
              ))}
            </div>
            <div className="relative z-20 flex items-end justify-between gap-6 pt-16 pb-12 lg:absolute lg:inset-x-10 lg:bottom-0 lg:pt-0 lg:pb-14">
              <div>
                <p className="font-tf-serif text-[26px] leading-tight lg:max-w-[calc(25vw-50px)] lg:text-[28px] xl:text-[34px]">{hero.tagline}</p>
                <PillLink href={hero.cta.href} variant={fondo.claro ? "verde" : "lima"} className="mt-5 min-h-[50px] px-8 text-[15px]">
                  {hero.cta.label}
                </PillLink>
              </div>
              <p className="text-right text-[15px] leading-snug">
                {hero.lugar}
                <br />
                <span className={cn(!fondo.claro && "text-lima-claro")}>{hero.estado}</span>
              </p>
            </div>
            <div aria-hidden="true" className="absolute inset-x-0 top-full h-10" style={ondas} />
          </div>
        );
      })}

      <div className={cn("absolute right-2.5 bottom-[116px] z-20 flex lg:right-[30px] lg:bottom-[112px]", claro ? "text-verde-profundo" : "text-crema-claro")}>
        {BATIDOS.map((b, i) => (
          <button
            key={b.src}
            type="button"
            aria-label={`${hero.verBatido} ${i + 1}`}
            aria-current={i === activo}
            onClick={() => ir.current(i)}
            className="inline-flex size-11 cursor-pointer items-center justify-center bg-transparent text-[15px] tabular-nums"
          >
            <span className={cn("border-b pb-0.5", i === activo ? "border-current" : "border-transparent")}>0{i + 1}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
