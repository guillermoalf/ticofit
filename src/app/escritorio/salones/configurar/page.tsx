import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { DeskPageHeader } from "@/components/desk/page-header";
import type { Discipline, Salon } from "@/lib/schedule";
import { activeSedeIds, requireStaff } from "@/lib/staff/context";
import { createClient } from "@/lib/supabase/server";
import { AddItem, DisciplineItem, SalonItem } from "./rows";

export const dynamic = "force-dynamic";

/** Salones per sede and the shared disciplines, each one a name (plus its cupo). */
export default async function ConfigurePage() {
  const staff = await requireStaff("salons.manage");
  const sedeIds = await activeSedeIds(staff);
  const supabase = await createClient();
  const [{ data: sedes }, { data: salones }, { data: disciplines }] = await Promise.all([
    supabase.from("sedes").select("id, name").in("id", sedeIds).order("sort_order"),
    supabase.from("salones").select("id, sede_id, name, capacity, sort_order, active").in("sede_id", sedeIds).eq("active", true).order("sort_order").order("name"),
    supabase.from("disciplines").select("id, slug, name, default_capacity, default_minutes, sort_order, active").eq("active", true).order("sort_order").order("name"),
  ]);
  const rooms = (salones ?? []) as Salon[];
  const list = (disciplines ?? []) as Discipline[];

  return (
    <>
      <p className="mb-2 text-sm">
        <Link href="/escritorio/salones" className="font-semibold underline underline-offset-2">
          ← Salones
        </Link>
      </p>
      <DeskPageHeader title="Salones y disciplinas" />
      <div className="max-w-3xl space-y-4">
        {((sedes ?? []) as { id: string; name: string }[]).map((sede) => {
          const mine = rooms.filter((r) => r.sede_id === sede.id);
          return (
            <Card key={sede.id} title={`Salones · ${sede.name}`} count={mine.length}>
              {mine.map((r) => (
                <SalonItem key={r.id} salon={r} />
              ))}
              <AddItem kind="salon" sedeId={sede.id} />
            </Card>
          );
        })}
        <Card title="Disciplinas" count={list.length}>
          {list.map((d) => (
            <DisciplineItem key={d.id} discipline={d} />
          ))}
          <AddItem kind="discipline" />
        </Card>
      </div>
    </>
  );
}

function Card({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <details open className="group/card rounded-2xl border border-border bg-surface">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3.5 [&::-webkit-details-marker]:hidden">
        <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-muted transition-transform group-open/card:rotate-90" />
        <h2 className="text-lg font-semibold">
          {title} <span className="font-normal text-muted">({count})</span>
        </h2>
      </summary>
      <ul className="divide-y divide-border border-t border-border">{children}</ul>
    </details>
  );
}
