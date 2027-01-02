import Link from "next/link";
import { notFound } from "next/navigation";

import { DeskPageHeader } from "@/components/desk/page-header";
import { addDays, formatMoment } from "@/lib/clients/body";
import { crInstant } from "@/lib/schedule";
import { colones, hoursLabel } from "@/lib/staff/clock";
import { requireStaff } from "@/lib/staff/context";
import { can } from "@/lib/staff/permissions";
import { RUN_STATUS, attendance, attendanceTotals, loadRun, missingRates, periodLabel, periodName, totals, type Mark } from "@/lib/staff/payroll";
import { createClient } from "@/lib/supabase/server";
import { RunActions } from "./run-actions";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** One payroll run: a line per person, editable while it is a draft. */
export default async function RunPage({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff("payroll.manage");
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const supabase = await createClient();
  const data = await loadRun(supabase, id);
  if (!data) notFound();
  const { run, lines, names } = data;
  const { data: entries } = await supabase
    .from("staff_time_entries")
    .select("staff_id, clock_in, clock_out, note")
    .in("staff_id", lines.map((l) => l.staff_id))
    .gte("clock_in", crInstant(run.period_start, "00:00"))
    .lt("clock_in", crInstant(addDays(run.period_end, 1), "00:00"));
  const clock = (staffId: string) =>
    attendanceTotals(
      attendance(
        ((entries ?? []) as (Mark & { staff_id: string })[]).filter((e) => e.staff_id === staffId),
        run.period_start,
        run.period_end,
      ),
    );
  const t = totals(lines);
  const missing = missingRates(run.rates);
  const draft = run.status === "draft";

  return (
    <>
      <p className="mb-2 text-sm">
        <Link href="/escritorio/planilla" className="font-semibold underline underline-offset-2">
          ← Planillas
        </Link>
      </p>
      <DeskPageHeader
        title={periodName(run)}
        description={`${periodLabel(run)} · ${RUN_STATUS[run.status]}${
          run.approved_at ? ` · aprobada por ${names.get(run.approved_by_staff ?? "") ?? "—"} el ${formatMoment(run.approved_at)}` : ""
        }${run.paid_at ? ` · pagada el ${formatMoment(run.paid_at)}` : ""}`}
      />

      <RunActions id={run.id} status={run.status} canDelete={can(staff, "data.delete")} />

      {draft && missing.length > 0 && (
        <p className="mb-6 rounded-2xl border border-border-strong bg-surface px-5 py-4 text-[15px]">
          <strong>Faltan tarifas:</strong> {missing.join(", ")}.{" "}
          <Link href="/escritorio/planilla?tab=tarifas" className="font-semibold underline underline-offset-2">
            Ponerlas
          </Link>
        </p>
      )}

      <dl className="mb-6 grid gap-3 sm:grid-cols-4">
        {[
          ["Bruto", t.gross],
          ["Deducciones", t.deductions],
          ["Neto a pagar", t.net],
          ["Cargas del patrono", t.employer],
        ].map(([label, value]) => (
          <div key={label as string} className="rounded-2xl border border-border bg-surface px-4 py-3">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="font-tf-serif text-[26px] tabular-nums">{colones(value as number)}</dd>
          </div>
        ))}
      </dl>

      {lines.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border-strong bg-surface px-5 py-10 text-center text-muted">
          Nadie con salario en esta quincena.
        </p>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
          {lines.map((l) => {
            const c = clock(l.staff_id);
            return (
              <li key={l.id}>
                <Link
                  href={`/escritorio/planilla/${run.id}/${l.staff_id}`}
                  className="flex items-center gap-x-6 px-5 py-4 hover:bg-surface-hover"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{l.full_name}</span>
                    <span className="text-sm text-muted">
                      {c.hours > 0 || c.missing > 0 ? `${hoursLabel(c.hours)} marcadas` : "Sin marcas"}
                      {c.missing > 0 && <strong className="text-[var(--danger)]"> · Falta una salida</strong>}
                    </span>
                  </span>
                  <strong className="tabular-nums">{colones(l.net)}</strong>
                  <span aria-hidden="true">→</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
