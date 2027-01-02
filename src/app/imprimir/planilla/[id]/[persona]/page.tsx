import { notFound, redirect } from "next/navigation";

import { appCssVars } from "@/config/brand";
import { formatMoment } from "@/lib/clients/body";
import { displaySerif } from "@/lib/fonts";
import { requireProfile } from "@/lib/portal";
import { colones } from "@/lib/staff/clock";
import { getStaff, isDeskRole } from "@/lib/staff/context";
import { can } from "@/lib/staff/permissions";
import { RUN_STATUS, earnings, loadRun, periodLabel, periodName, type Concept } from "@/lib/staff/payroll";
import { createClient } from "@/lib/supabase/server";
import { PrintButton } from "../../../rutina/[id]/print-button";

export const dynamic = "force-dynamic";
export const metadata = { title: "Comprobante de pago" };

const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** One person's payslip, to print or save as PDF. Payroll holders only. */
export default async function PayslipPage({ params }: { params: Promise<{ id: string; persona: string }> }) {
  const { profile } = await requireProfile();
  if (!isDeskRole(profile.role)) redirect("/portal");
  const staff = await getStaff();
  if (!staff) redirect("/bloqueo");
  if (!can(staff, "payroll.manage")) redirect("/escritorio");
  const { id, persona } = await params;
  if (!UUID_RE.test(id) || !UUID_RE.test(persona)) notFound();
  const supabase = await createClient();
  const [data, { data: emp }] = await Promise.all([
    loadRun(supabase, id),
    supabase.from("staff_employment").select("cedula, job_title, iban").eq("staff_id", persona).maybeSingle(),
  ]);
  const line = data?.lines.find((l) => l.staff_id === persona);
  if (!data || !line) notFound();
  const { run } = data;

  const income: Concept[] = [...earnings(line), { label: "Incapacidad (días 1 a 3)", amount: Number(line.sick_pay) }];
  const deductions: Concept[] = [
    { label: "CCSS", amount: Number(line.ccss_employee) },
    { label: "Banco Popular", amount: Number(line.banco_popular) },
    { label: "Impuesto sobre la renta", amount: Number(line.income_tax) },
    { label: "Otras deducciones", amount: Number(line.other_deductions) },
  ];
  const who = [emp?.cedula && `Cédula ${emp.cedula}`, emp?.job_title, emp?.iban].filter(Boolean).join(" · ");

  return (
    <div style={appCssVars()} className={`${displaySerif.variable} min-h-screen bg-base text-ink print:bg-white`}>
      <main className="mx-auto max-w-2xl px-5 py-8 print:max-w-none print:p-0">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <a href={`/escritorio/planilla/${run.id}/${persona}`} className="text-sm text-muted hover:text-ink">
            ← Volver
          </a>
          <PrintButton />
        </div>
        <header className="mb-6 border-b border-border pb-4">
          <p className="text-sm text-muted">ticofit wellness club · Comprobante de pago</p>
          <h1 className="font-tf-serif text-[32px] leading-tight">{line.full_name}</h1>
          {who && <p className="text-[14px]">{who}</p>}
          <p className="text-[14px]">{periodName(run)} · {periodLabel(run)}</p>
        </header>
        <Concepts title="Ingresos" rows={income} total={Number(line.gross) + Number(line.sick_pay)} />
        <Concepts
          title="Deducciones"
          rows={deductions}
          total={Number(line.gross) + Number(line.sick_pay) - Number(line.net)}
        />
        <p className="flex items-baseline justify-between border-t border-border-strong pt-4">
          <span className="font-semibold">Neto</span>
          <span className="font-tf-serif text-[32px] tabular-nums">{colones(line.net)}</span>
        </p>
        <p className="mt-6 text-[13px] text-muted">
          {run.paid_at ? `Pagado el ${formatMoment(run.paid_at)}` : RUN_STATUS[run.status]}
          {line.note && ` · ${line.note}`}
        </p>
      </main>
    </div>
  );
}

function Concepts({ title, rows, total }: { title: string; rows: Concept[]; total: number }) {
  return (
    <section className="mb-6">
      <h2 className="mb-2 font-semibold">{title}</h2>
      <dl className="text-[15px]">
        {rows
          .filter((r) => r.amount)
          .map((r) => (
            <div key={r.label} className="flex justify-between gap-4 border-b border-border py-2">
              <dt>{r.label}</dt>
              <dd className="tabular-nums">{colones(r.amount)}</dd>
            </div>
          ))}
        <div className="flex justify-between gap-4 py-2 font-semibold">
          <dt>Total</dt>
          <dd className="tabular-nums">{colones(total)}</dd>
        </div>
      </dl>
    </section>
  );
}
