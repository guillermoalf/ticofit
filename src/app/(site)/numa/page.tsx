import type { Metadata } from "next";

import { NumaLogo } from "@/components/brand/numa-logo";
import { PillLink } from "@/components/site/pill-link";
import { SiteFooter } from "@/components/site/site-footer";
import { landing } from "@/content/landing";

const { proximamente } = landing.numa;

export const metadata: Metadata = {
  title: landing.meta.numa.title,
  description: landing.meta.numa.description,
};

/**
 * Placeholder while the real photos and the final layout of nüma are on their
 * way. The previous page's content still lives in landing.numa for the rebuild.
 */
export default function NumaPage() {
  return (
    <>
      <section className="flex min-h-[calc(100dvh-80px)] flex-col items-center justify-center bg-lima-claro px-5 py-24 text-center text-verde-profundo lg:px-12">
        <NumaLogo className="h-auto w-[min(56vw,260px)]" title="nüma protein bar & coffee" />
        <span className="mt-10 inline-block rounded-full border border-verde-profundo px-[18px] py-[7px] text-[11px] tracking-[2.4px]">
          {proximamente.kicker}
        </span>
        <h1 className="mt-6 font-tf-serif text-[44px] leading-[1] font-normal md:text-[72px]">
          {proximamente.titulo}
          <br />
          <span className="italic">{proximamente.tituloItalico}</span>
        </h1>
        <p className="mt-6 max-w-[520px] text-[17px] leading-[1.6]">{proximamente.texto}</p>
        <PillLink href={proximamente.cta.href} variant="verde" className="mt-10 min-h-[52px] px-[34px] text-[16px]">
          {proximamente.cta.label}
        </PillLink>
      </section>

      <SiteFooter />
    </>
  );
}
