/** Payroll (migrations 0029 and 0044): types, labels and the loader shared by the desk, CSV and print views. */

import type { SupabaseClient } from "@supabase/supabase-js";

import { addDays, formatDate } from "@/lib/clients/body";
import { crDate, crTime } from "@/lib/schedule";
import { hoursBetween } from "@/lib/staff/clock";

export type PayType = "monthly" | "hourly" | "per_class";
export type RunStatus = "draft" | "approved" | "paid";
export type Period = "monthly" | "biweekly" | "weekly";

export const PAY_TYPES: Record<PayType, { label: string; unit: string; one: string; rate: string }> = {
  monthly: { label: "Salario mensual", unit: "días", one: "día", rate: "Salario mensual (₡)" },
  hourly: { label: "Por hora", unit: "horas", one: "hora", rate: "Pago por hora (₡)" },
  per_class: { label: "Por clase", unit: "clases", one: "clase", rate: "Pago por clase (₡)" },
};

/** "1 hora", "7,5 horas", "15 días". */
export function quantityLabel(qty: number, type: PayType): string {
  const n = Number(qty);
  return `${n.toLocaleString("es-CR", { maximumFractionDigits: 2 })} ${n === 1 ? PAY_TYPES[type].one : PAY_TYPES[type].unit}`;
}

export const PERIODS: Record<Period, string> = {
  monthly: "Mensual",
  biweekly: "Quincenal",
  weekly: "Semanal",
};

export const RUN_STATUS: Record<RunStatus, string> = {
  draft: "Borrador",
  approved: "Aprobada",
  paid: "Pagada",
};

export type Run = {
  id: string;
  period: Period;
  period_start: string;
  period_end: string;
  status: RunStatus;
  rates: Record<string, unknown>;
  note: string | null;
  computed_at: string | null;
  approved_at: string | null;
  approved_by_staff: string | null;
  paid_at: string | null;
  paid_by_staff: string | null;
};

export type Line = {
  id: string;
  staff_id: string;
  pay_type: PayType;
  rate: number;
  quantity: number;
  quantity_override: number | null;
  unpaid_days: number;
  sick_days_employer: number;
  sick_days_ccss: number;
  overtime_hours: number;
  holiday_days: number;
  bonus: number;
  other_deductions: number;
  note: string | null;
  gross: number;
  sick_pay: number;
  ccss_employee: number;
  banco_popular: number;
  income_tax: number;
  net: number;
  employer_charges: number;
};

export type Person = {
  staff_id: string;
  full_name: string;
  active: boolean;
  job_title: string | null;
  hire_date: string | null;
  pay_type: PayType | null;
  rate: number | null;
  has_iban: boolean;
  aguinaldo_from: string;
  aguinaldo_to: string;
  aguinaldo: number;
  vacation_accrued: number | null;
  /** Days after the opening date, taken and planned. */
  vacation_taken: number;
  vacation_opening_days: number | null;
  vacation_opening_date: string | null;
  aguinaldo_opening: number | null;
};

export const RUN_SELECT =
  "id, period, period_start, period_end, status, rates, note, computed_at, approved_at, approved_by_staff, paid_at, paid_by_staff";
const LINE_SELECT =
  "id, staff_id, pay_type, rate, quantity, quantity_override, unpaid_days, sick_days_employer, sick_days_ccss, overtime_hours, holiday_days, bonus, other_deductions, note, gross, sick_pay, ccss_employee, banco_popular, income_tax, net, employer_charges";

export function periodLabel(run: Pick<Run, "period_start" | "period_end">): string {
  return `${formatDate(run.period_start)} al ${formatDate(run.period_end)}`;
}

/** "2026-12-16" to "2026-12-31". Monthly salaries are paid on the 15th and on the last day. */
export function halfOf(date: string): { start: string; end: string } {
  const [y, m, d] = date.split("-").map(Number);
  const month = date.slice(0, 7);
  if (d <= 15) return { start: `${month}-01`, end: `${month}-15` };
  return { start: `${month}-16`, end: `${month}-${new Date(Date.UTC(y, m, 0)).getUTCDate()}` };
}

export type Concept = { label: string; amount: number };

/** What makes up a line's pay, rounded as payroll_line_compute() does, so it adds up to the gross. */
export function earnings(l: Line): Concept[] {
  const rate = Number(l.rate);
  const qty = Number(l.quantity_override ?? l.quantity);
  const round = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
  const bonus = { label: "Extra", amount: Number(l.bonus) };
  if (l.pay_type !== "monthly") {
    return [{ label: quantityLabel(qty, l.pay_type), amount: round(Number(l.gross) - bonus.amount) }, bonus].filter((c) => c.amount);
  }
  const overtime = round((rate / 240) * 1.5 * Number(l.overtime_hours));
  const holidays = round((rate / 30) * Number(l.holiday_days));
  const paid = qty - Number(l.unpaid_days) - Number(l.sick_days_employer) - Number(l.sick_days_ccss);
  return [
    { label: `Salario (${quantityLabel(paid, "monthly")})`, amount: round(Number(l.gross) - overtime - holidays - bonus.amount) },
    { label: `Horas extra (${quantityLabel(l.overtime_hours, "hourly")})`, amount: overtime },
    { label: `Feriados trabajados (${quantityLabel(l.holiday_days, "monthly")})`, amount: holidays },
    bonus,
  ].filter((c, i) => i === 0 || c.amount);
}

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "setiembre", "octubre", "noviembre", "diciembre"];

/** "Primera quincena de enero"; other periods show their dates. */
export function periodName(run: Pick<Run, "period" | "period_start" | "period_end">): string {
  if (run.period !== "biweekly") return `Planilla del ${periodLabel(run)}`;
  const [, m, d] = run.period_start.split("-").map(Number);
  return `${d === 1 ? "Primera" : "Segunda"} quincena de ${MONTHS[m - 1]}`;
}

export type Mark = { clock_in: string; clock_out: string | null; note: string | null };
export type Day = { date: string; marks: string[]; hours: number; extra: number; missingOut: boolean };

const WORKDAY = 8;
const MAX_SHIFT = 16;

/**
 * Attendance day by day. A mark with no exit adds no hours: still open after 16 h,
 * or closed by staff_clock() one minute after the entry ("Sin salida marcada").
 * What passes 8 hours in a day is the overtime to suggest.
 */
export function attendance(entries: Mark[], from: string, to: string): Day[] {
  const days: Day[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    const day: Day = { date, marks: [], hours: 0, extra: 0, missingOut: false };
    for (const e of entries.filter((x) => crDate(x.clock_in) === date).sort((a, b) => a.clock_in.localeCompare(b.clock_in))) {
      const hours = hoursBetween(e.clock_in, e.clock_out);
      const forgotten = e.clock_out ? hours <= 1.5 / 60 && !!e.note?.includes("Sin salida marcada") : hours > MAX_SHIFT;
      if (forgotten) day.missingOut = true;
      else if (e.clock_out) day.hours += hours;
      day.marks.push(`${crTime(e.clock_in)} – ${forgotten ? "?" : e.clock_out ? crTime(e.clock_out) : "adentro"}`);
    }
    day.extra = Math.max(0, day.hours - WORKDAY);
    days.push(day);
  }
  return days;
}

export function attendanceTotals(days: Day[]) {
  const sum = (k: "hours" | "extra") => Math.round(days.reduce((s, d) => s + d[k], 0) * 100) / 100;
  return { hours: sum("hours"), extra: sum("extra"), missing: days.filter((d) => d.missingOut).length };
}

/** Rates a run was computed with that are still empty: the screen warns about them. */
export function missingRates(rates: Record<string, unknown>): string[] {
  const out: string[] = [];
  if (rates.ccss_employee_pct == null) out.push("CCSS del trabajador");
  if (rates.ccss_employer_pct == null) out.push("cargas del patrono");
  if (rates.banco_popular_pct == null) out.push("Banco Popular");
  if (!Array.isArray(rates.income_tax_brackets) || rates.income_tax_brackets.length === 0) out.push("tramos de renta");
  return out;
}

export function totals(lines: Line[]) {
  const sum = (k: keyof Line) => lines.reduce((s, l) => s + Number(l[k] ?? 0), 0);
  return {
    gross: sum("gross"),
    sick: sum("sick_pay"),
    deductions: sum("ccss_employee") + sum("banco_popular") + sum("income_tax") + sum("other_deductions"),
    net: sum("net"),
    employer: sum("employer_charges"),
  };
}

/** A run with its lines and everyone's name; null when not found or not allowed. */
export async function loadRun(supabase: SupabaseClient, id: string) {
  const [{ data: run }, { data: lines }, { data: people }] = await Promise.all([
    supabase.from("payroll_runs").select(RUN_SELECT).eq("id", id).maybeSingle(),
    supabase.from("payroll_lines").select(LINE_SELECT).eq("run_id", id),
    supabase.from("staff").select("id, full_name"),
  ]);
  if (!run) return null;
  const names = new Map(((people ?? []) as { id: string; full_name: string }[]).map((p) => [p.id, p.full_name]));
  const rows = ((lines ?? []) as Line[])
    .map((l) => ({ ...l, full_name: names.get(l.staff_id) ?? "—" }))
    .sort((a, b) => a.full_name.localeCompare(b.full_name, "es"));
  return { run: run as Run, lines: rows, names };
}
