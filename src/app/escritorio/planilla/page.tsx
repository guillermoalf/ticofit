import Link from "next/link";

import { DeskPageHeader } from "@/components/desk/page-header";
import { addDays, formatDate, todayCR } from "@/lib/clients/body";
import { colones } from "@/lib/staff/clock";
import { requireStaff } from "@/lib/staff/context";
import {
  RUN_SELECT,
  RUN_STATUS,
  missingRates,
  halfOf,
  periodLabel,
  periodName,
  totals,
  type Line,
  type Person,
  type Run,
} from "@/lib/staff/payroll";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { OpenRun } from "./open-run";
import { PersonRow, type PersonRun } from "./people";
import { VacationRow, type Vacation } from "./vacations";
import { RatesForm, type TaxYear } from "./rates";
import { InfoTip } from "@/components/ui/info-tip";

export const dynamic = "force-dynamic";

const TABS = [
  { id: "planillas", label: "Planillas" },
  { id: "personas", label: "Personas" },
  { id: "vacaciones", label: "Vacaciones" },
  { id: "tarifas", label: "Tarifas" },
];

/** Payroll: runs, each person's payroll data (aguinaldo, vacations) and the rates. Payroll holders only. */
export default async function PayrollPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  await requireStaff("payroll.manage");
  const query = await searchParams;
  const tab = TABS.find((t) => t.id === query.tab)?.id ?? "planillas";
  const supabase = await createClient();
  const { data: rateRows } = await supabase.from("payroll_rates").select("key, value");
  const rates = Object.fromEntries(((rateRows ?? []) as { key: string; value: unknown }[]).map((r) => [r.key, r.value]));
  const { data: taxRows } = await supabase.from("payroll_tax_years").select("year, brackets, child_credit, spouse_credit").order("year");
  const taxes = (taxRows ?? []) as TaxYear[];
  const year = Number(todayCR().slice(0, 4));
  const missing = missingRates({ ...rates, income_tax_brackets: taxes.find((t) => t.year === year)?.brackets });

  return (
    <>
      <DeskPageHeader
        title="Planilla"
        info="Solo la ven los dueños. El aguinaldo y las vacaciones se calculan solos."
      />
      <nav aria-label="Planilla" className="mb-6 flex flex-wrap gap-x-5 border-b border-border">
        {TABS.map((t) => (
          <Link
            key={t.id}
            href={`/escritorio/planilla?tab=${t.id}`}
            aria-current={t.id === tab ? "page" : undefined}
            className={cn(
              "-mb-px inline-flex min-h-11 items-center border-b-2 text-[15px]",
              t.id === tab ? "border-primary font-semibold text-ink" : "border-transparent text-muted hover:text-ink",
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {missing.length > 0 && tab !== "tarifas" && (
        <p className="mb-6 rounded-2xl border border-border-strong bg-surface px-5 py-4 text-[15px]">
          <strong>Faltan tarifas:</strong> {missing.join(", ")}.{" "}
          <Link href="/escritorio/planilla?tab=tarifas" className="font-semibold underline underline-offset-2">
            Ponerlas
          </Link>
        </p>
      )}

      {tab === "planillas" && <Runs />}
      {tab === "personas" && <People taxFree={taxes.find((t) => t.year === year)?.brackets[0]?.to ?? null} />}
      {tab === "vacaciones" && <Vacations />}
      {tab === "tarifas" && <RatesForm rates={rates} taxes={taxes} year={year} />}
    </>
  );
}

async function Runs() {
  const supabase = await createClient();
  const [{ data: runs }, { data: lines }] = await Promise.all([
    supabase.from("payroll_runs").select(RUN_SELECT).order("period_start", { ascending: false }).limit(36),
    supabase.from("payroll_lines").select("run_id, gross, ccss_employee, banco_popular, income_tax, other_deductions, net, employer_charges, sick_pay"),
  ]);
  const byRun = new Map<string, Line[]>();
  for (const l of (lines ?? []) as (Line & { run_id: string })[]) byRun.set(l.run_id, [...(byRun.get(l.run_id) ?? []), l]);
  const list = (runs ?? []) as Run[];
  // This half month and the one before are always there, opened or not.
  const current = halfOf(todayCR());
  const waiting = [current, halfOf(addDays(current.start, -1))]
    .filter((h) => !list.some((r) => r.period_start <= h.end && r.period_end >= h.start))
    .map((h) => ({ period: "biweekly" as const, period_start: h.start, period_end: h.end }));
  const rows = [...list, ...waiting].sort((a, b) => b.period_start.localeCompare(a.period_start));

  return (
        <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
          {rows.map((r) => {
            if (!("id" in r)) return <OpenRun key={r.period_start} start={r.period_start} name={periodName(r)} dates={periodLabel(r)} />;
            const t = totals(byRun.get(r.id) ?? []);
            return (
              <li key={r.id}>
                <Link href={`/escritorio/planilla/${r.id}`} className="flex flex-wrap items-center gap-x-6 gap-y-1 px-5 py-4 hover:bg-surface-hover">
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{periodName(r)}</span>
                    <span className="text-sm text-muted">
                      {periodLabel(r)} · {RUN_STATUS[r.status]}
                    </span>
                  </span>
                  <strong className="tabular-nums">{colones(t.net)}</strong>
                  <span aria-hidden="true">→</span>
                </Link>
              </li>
            );
          })}
        </ul>
  );
}

/** Everyone on the gym's payroll: the system administrator is not. */
async function payrollPeople(): Promise<Person[]> {
  const supabase = await createClient();
  const [{ data: people }, { data: admins }] = await Promise.all([
    supabase.rpc("payroll_people"),
    supabase.from("staff").select("id").eq("role_id", "superadmin"),
  ]);
  const outside = new Set(((admins ?? []) as { id: string }[]).map((s) => s.id));
  return ((people ?? []) as Person[]).filter((p) => !outside.has(p.staff_id));
}

async function Vacations() {
  const supabase = await createClient();
  const [list, { data }] = await Promise.all([
    payrollPeople(),
    supabase.from("staff_vacations").select("id, staff_id, start_date, end_date, days, note").order("start_date", { ascending: false }),
  ]);
  const vacations = (data ?? []) as (Vacation & { staff_id: string })[];
  return (
    <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
      {list.map((p) => (
        <VacationRow key={p.staff_id} person={p} vacations={vacations.filter((v) => v.staff_id === p.staff_id)} today={todayCR()} />
      ))}
    </ul>
  );
}

async function People({ taxFree }: { taxFree: number | null }) {
  const supabase = await createClient();
  const [list, { data: employment }, { data: runs }, { data: lines }] = await Promise.all([
    payrollPeople(),
    supabase.from("staff_employment").select("staff_id, cedula, job_title, hire_date, end_date, iban, rate, children, spouse_credit"),
    supabase.from("payroll_runs").select(RUN_SELECT).order("period_start", { ascending: false }).limit(24),
    supabase.from("payroll_lines").select("run_id, staff_id, net"),
  ]);
  const nets = new Map(
    ((lines ?? []) as { run_id: string; staff_id: string; net: number }[]).map((l) => [`${l.run_id}/${l.staff_id}`, Number(l.net)]),
  );
  const history = (staffId: string): PersonRun[] =>
    ((runs ?? []) as Run[])
      .filter((r) => nets.has(`${r.id}/${staffId}`))
      .map((r) => ({
        href: `/escritorio/planilla/${r.id}/${staffId}`,
        name: `${periodName(r)} ${r.period_start.slice(0, 4)}`,
        status: RUN_STATUS[r.status],
        net: nets.get(`${r.id}/${staffId}`)!,
      }));
  const emp = new Map(
    ((employment ?? []) as { staff_id: string; cedula: string | null; job_title: string | null; hire_date: string | null; end_date: string | null; iban: string | null; children: number; spouse_credit: boolean; rate: number | null }[]).map(
      (e) => [e.staff_id, e],
    ),
  );
  const range = list[0] ? `${formatDate(list[0].aguinaldo_from)} al ${formatDate(list[0].aguinaldo_to)}` : "";

  return (
    <>
      <p className="mb-4 text-[15px] text-muted">
        Aguinaldo del {range} <InfoTip text="Lo ganado en planillas aprobadas o pagadas, entre 12. Las personas se agregan desde Personal." />
      </p>
      <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
        {list.map((p) => {
          const e = emp.get(p.staff_id);
          return (
            <PersonRow
              key={p.staff_id}
              person={p}
              employment={{
                cedula: e?.cedula ?? "",
                job_title: e?.job_title ?? "",
                hire_date: e?.hire_date ?? "",
                end_date: e?.end_date ?? "",
                iban: e?.iban ?? "",
                children: e?.children ? String(e.children) : "",
                spouse_credit: e?.spouse_credit ?? false,
                aguinaldo_opening: p.aguinaldo_opening != null ? String(Number(p.aguinaldo_opening)) : "",
                rate: e?.rate != null ? String(Number(e.rate)) : "",
              }}
              runs={history(p.staff_id)}
              taxFree={taxFree}
            />
          );
        })}
      </ul>
    </>
  );
}
