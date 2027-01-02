import Link from "next/link";
import { notFound } from "next/navigation";
import { FileText, Pencil } from "lucide-react";

import { DeskPageHeader } from "@/components/desk/page-header";
import { addDays, todayCR } from "@/lib/clients/body";
import { crInstant, dayLabel } from "@/lib/schedule";
import { colones, hoursLabel } from "@/lib/staff/clock";
import { requireStaff } from "@/lib/staff/context";
import { RUN_STATUS, attendance, attendanceTotals, earnings, loadRun, periodLabel, periodName, type Concept, type Mark } from "@/lib/staff/payroll";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { Adjustments } from "./adjustments";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** "miércoles 16": the month is already in the title. */
const shortDay = (date: string) =>
  `${new Intl.DateTimeFormat("es-CR", { timeZone: "UTC", weekday: "long" }).format(new Date(`${date}T00:00:00Z`))} ${Number(date.slice(8))}`;
const CARD = "rounded-2xl border border-border bg-surface";

/** One person in one payroll: their marks day by day, what they are paid and the adjustments. */
export default async function PersonRunPage({ params }: { params: Promise<{ id: string; persona: string }> }) {
  await requireStaff("payroll.manage");
  const { id, persona } = await params;
  if (!UUID_RE.test(id) || !UUID_RE.test(persona)) notFound();
  const supabase = await createClient();
  const data = await loadRun(supabase, id);
  const line = data?.lines.find((l) => l.staff_id === persona);
  if (!data || !line) notFound();
  const { run } = data;
  const { data: entries } = await supabase
    .from("staff_time_entries")
    .select("clock_in, clock_out, note")
    .eq("staff_id", persona)
    .gte("clock_in", crInstant(run.period_start, "00:00"))
    .lt("clock_in", crInstant(addDays(run.period_end, 1), "00:00"));
  const today = todayCR();
  const days = attendance((entries ?? []) as Mark[], run.period_start, run.period_end < today ? run.period_end : today);
  const clock = attendanceTotals(days);

  const rows: Concept[] = [
    ...earnings(line),
    { label: "Incapacidad (días 1 a 3)", amount: Number(line.sick_pay) },
    { label: "CCSS", amount: -Number(line.ccss_employee) },
    { label: "Banco Popular", amount: -Number(line.banco_popular) },
    { label: "Renta", amount: -Number(line.income_tax) },
    { label: "Otras deducciones", amount: -Number(line.other_deductions) },
  ].filter((r) => r.amount);

  return (
    <>
      <p className="mb-2 text-sm">
        <Link href={`/escritorio/planilla/${run.id}`} className="font-semibold underline underline-offset-2">
          ← {periodName(run)}
        </Link>
      </p>
      <DeskPageHeader title={line.full_name} description={`${periodLabel(run)} · ${RUN_STATUS[run.status]}`} />

      <div className="grid items-start gap-8 lg:grid-cols-2">
        <section>
          <div className="mb-1 flex min-h-11 items-center justify-between gap-4">
            <h2 className="text-lg font-semibold">Marcas</h2>
            <p className="text-[15px] font-semibold tabular-nums">{hoursLabel(clock.hours)}</p>
          </div>
          {days.length === 0 ? (
            <p className={`${CARD} px-5 py-8 text-center text-muted`}>Sin marcas todavía.</p>
          ) : (
            <ul className={`${CARD} divide-y divide-border overflow-hidden`}>
              {days.map((d) => (
                <li key={d.date} className="flex min-h-14 items-center gap-3 py-1.5 pl-5 pr-2">
                  <div className="min-w-0 flex-1">
                    <p className={cn("text-[15px] first-letter:uppercase", d.marks.length === 0 && "text-muted")}>{shortDay(d.date)}</p>
                    {d.hours > 0 && (
                      <p className="text-sm tabular-nums text-muted">
                        <span className="whitespace-nowrap">{hoursLabel(d.hours)}</span>
                        {d.extra > 0 && <> <strong className="whitespace-nowrap text-ink">+{hoursLabel(d.extra)}</strong></>}
                      </p>
                    )}
                  </div>
                  <div className="text-right text-sm tabular-nums">
                    {d.marks.length === 0 && <span className="text-muted">—</span>}
                    {d.marks.map((m, i) => (
                      <span key={i} className="block">
                        {m}
                      </span>
                    ))}
                    {d.missingOut && <strong className="block text-[var(--danger)]">Falta la salida</strong>}
                  </div>
                  <Link
                    href={`/escritorio/reloj?dia=${d.date}`}
                    aria-label={`Corregir marcas del ${dayLabel(d.date)}`}
                    className="inline-flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-surface-hover"
                  >
                    <Pencil className="size-4" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="space-y-8">
          <section>
            <div className="mb-1 flex min-h-11 items-center justify-between gap-4">
              <h2 className="text-lg font-semibold">Pago</h2>
              <a
                href={`/imprimir/planilla/${run.id}/${persona}`}
                aria-label={`Comprobante de ${line.full_name}`}
                title="Comprobante"
                className="inline-flex size-11 items-center justify-center rounded-full hover:bg-surface-hover"
              >
                <FileText className="size-4" aria-hidden="true" />
              </a>
            </div>
            <dl className={`${CARD} px-5 py-2 text-[15px]`}>
              {rows.map((r) => (
                <div key={r.label} className="flex justify-between gap-4 border-b border-border py-2.5">
                  <dt>{r.label}</dt>
                  <dd className="tabular-nums">{colones(r.amount)}</dd>
                </div>
              ))}
              <div className="flex items-baseline justify-between gap-4 py-3">
                <dt className="font-semibold">Neto</dt>
                <dd className="font-tf-serif text-[28px] tabular-nums">{colones(line.net)}</dd>
              </div>
            </dl>
            {line.note && run.status !== "draft" && <p className="mt-3 text-sm text-muted">{line.note}</p>}
          </section>
          {run.status === "draft" && (
            <section>
              <h2 className="mb-3 text-lg font-semibold">Ajustes</h2>
              <div className={`${CARD} p-5`}>
                <Adjustments line={line} clockExtra={clock.extra} />
              </div>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
