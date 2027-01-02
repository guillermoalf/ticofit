"use server";

import { revalidatePath } from "next/cache";

import { clockError } from "@/lib/staff/clock";
import { staffForAction } from "@/lib/staff/context";
import type { RunStatus } from "@/lib/staff/payroll";
import { createClient } from "@/lib/supabase/server";

type Result = { ok: true; message: string; id?: string } | { ok: false; error: string };

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONEY_RE = /^\d{1,9}(\.\d{1,2})?$/;

function refresh() {
  revalidatePath("/escritorio/planilla", "layout");
}

async function payroll() {
  const auth = await staffForAction("payroll.manage");
  if (!auth.staff) return { error: auth.error } as const;
  return { supabase: await createClient() } as const;
}

/** Drafts always show today's salaries and rates; the first half goes first, the second settles its tax. */
async function refreshDrafts(supabase: Awaited<ReturnType<typeof createClient>>): Promise<string | null> {
  const { data, error } = await supabase.from("payroll_runs").select("id").eq("status", "draft").order("period_start");
  if (error) return clockError(error);
  for (const r of data as { id: string }[]) {
    const { error: failed } = await supabase.rpc("payroll_run_compute", { p_run_id: r.id });
    if (failed) return `Se guardó, pero la planilla en borrador no se actualizó. ${clockError(failed)}`;
  }
  return null;
}

/** "600.000,50" or "600000.5" → "600000.50"; "" stays "". */
function money(raw: string): string | null {
  const s = raw.trim().replace(/\s|₡/g, "");
  if (!s) return "";
  // Costa Rica writes 600.000,50; a dot followed by exactly three digits is thousands.
  const n = s.includes(",")
    ? s.replace(/\./g, "").replace(",", ".")
    : /^\d{1,3}(\.\d{3})+$/.test(s)
      ? s.replace(/\./g, "")
      : s;
  return MONEY_RE.test(n) ? n : null;
}

export type EmploymentInput = {
  cedula: string;
  job_title: string;
  hire_date: string;
  end_date: string;
  iban: string;
  rate: string;
  children: string;
  spouse_credit: boolean;
  aguinaldo_opening: string;
};

export async function saveEmploymentAction(staffId: string, input: EmploymentInput): Promise<Result> {
  const p = await payroll();
  if ("error" in p) return { ok: false, error: p.error! };
  const rate = money(input.rate);
  const opening = money(input.aguinaldo_opening);
  if (rate === null || opening === null) return { ok: false, error: "Revisá el monto: solo números." };
  if (input.hire_date && !DATE_RE.test(input.hire_date)) return { ok: false, error: "Revisá la fecha de ingreso." };
  if (input.end_date && !DATE_RE.test(input.end_date)) return { ok: false, error: "Revisá la fecha de salida." };
  if (input.children && !/^\d{1,2}$/.test(input.children)) return { ok: false, error: "Revisá la cantidad de hijos." };
  const { error } = await p.supabase.rpc("employment_save", {
    p_staff_id: staffId,
    p_data: { ...input, rate, aguinaldo_opening: opening, pay_type: "monthly" },
  });
  if (error) return { ok: false, error: clockError(error) };
  const stale = await refreshDrafts(p.supabase);
  refresh();
  if (stale) return { ok: false, error: stale };
  return { ok: true, message: "Datos de planilla guardados." };
}

export async function addVacationAction(staffId: string, start: string, end: string, note: string): Promise<Result> {
  const p = await payroll();
  if ("error" in p) return { ok: false, error: p.error! };
  if (!DATE_RE.test(start) || !DATE_RE.test(end)) return { ok: false, error: "Poné el primer y el último día." };
  const { error } = await p.supabase.rpc("vacation_save", { p_staff_id: staffId, p_start: start, p_end: end, p_note: note });
  if (error) return { ok: false, error: clockError(error) };
  refresh();
  return { ok: true, message: "Vacaciones guardadas." };
}

/** The days a person had on a date, from before the system; both empty clears it. */
export async function setOpeningAction(staffId: string, days: string, date: string): Promise<Result> {
  const p = await payroll();
  if ("error" in p) return { ok: false, error: p.error! };
  const s = days.trim().replace(",", ".");
  if (s && !/^-?\d{1,3}(\.\d)?$/.test(s)) return { ok: false, error: "Revisá los días: solo números." };
  if (s && !DATE_RE.test(date)) return { ok: false, error: "Poné a qué fecha es ese saldo." };
  const { error } = await p.supabase.rpc("vacation_opening_set", {
    p_staff_id: staffId,
    p_days: s ? Number(s) : null,
    p_date: s ? date : null,
  });
  if (error) return { ok: false, error: clockError(error) };
  refresh();
  return { ok: true, message: "Saldo inicial guardado." };
}

export async function deleteVacationAction(id: string): Promise<Result> {
  const p = await payroll();
  if ("error" in p) return { ok: false, error: p.error! };
  const { error } = await p.supabase.rpc("vacation_delete", { p_id: id });
  if (error) return { ok: false, error: clockError(error) };
  refresh();
  return { ok: true, message: "Borrado." };
}

/** One percentage, as text ("9,83" or ""). */
export async function setRateAction(key: string, value: string): Promise<Result> {
  const p = await payroll();
  if ("error" in p) return { ok: false, error: p.error! };
  let json: unknown;
  const s = value.trim().replace(",", ".");
  if (s === "") json = null;
  else {
    const n = Number(s);
    if (!(n >= 0 && n <= (key === "vacation_days_per_50_weeks" ? 60 : 100))) return { ok: false, error: "Revisá el número." };
    json = n;
  }
  const { error } = await p.supabase.rpc("payroll_rate_set", { p_key: key, p_value: json });
  if (error) return { ok: false, error: clockError(error) };
  const stale = await refreshDrafts(p.supabase);
  refresh();
  if (stale) return { ok: false, error: stale };
  return { ok: true, message: "Guardado." };
}

export type TaxInput = { brackets: { from: string; to: string; pct: string }[]; child: string; spouse: string };

/** Income tax of one year: monthly brackets and credits. */
export async function saveTaxAction(year: number, input: TaxInput): Promise<Result> {
  const p = await payroll();
  if ("error" in p) return { ok: false, error: p.error! };
  const rows = [];
  for (const r of input.brackets) {
    const from = money(r.from);
    const to = money(r.to);
    const pct = Number(r.pct.replace(",", "."));
    if (from === null || from === "" || to === null || !r.pct.trim() || !(pct >= 0 && pct <= 100))
      return { ok: false, error: "Revisá los tramos." };
    rows.push({ from: Number(from), to: to === "" ? null : Number(to), pct });
  }
  const child = money(input.child);
  const spouse = money(input.spouse);
  if (child === null || spouse === null) return { ok: false, error: "Revisá los créditos." };
  const { error } = await p.supabase.rpc("payroll_tax_save", {
    p_year: year,
    p_brackets: rows,
    p_child: Number(child || 0),
    p_spouse: Number(spouse || 0),
  });
  if (error) return { ok: false, error: clockError(error) };
  const stale = await refreshDrafts(p.supabase);
  refresh();
  if (stale) return { ok: false, error: stale };
  return { ok: true, message: `Renta ${year} guardada.` };
}

export async function createRunAction(start: string): Promise<Result> {
  const p = await payroll();
  if ("error" in p) return { ok: false, error: p.error! };
  if (!DATE_RE.test(start)) return { ok: false, error: "Elegí el inicio del periodo." };
  const { data, error } = await p.supabase.rpc("payroll_run_create", { p_period_start: start });
  if (error) return { ok: false, error: clockError(error) };
  refresh();
  return { ok: true, message: "Planilla creada.", id: data as string };
}

export async function setRunStatusAction(id: string, status: RunStatus): Promise<Result> {
  const p = await payroll();
  if ("error" in p) return { ok: false, error: p.error! };
  const { error } = await p.supabase.rpc("payroll_run_set_status", { p_run_id: id, p_status: status });
  if (error) return { ok: false, error: clockError(error) };
  refresh();
  const msg: Record<RunStatus, string> = { draft: "Volvió a borrador.", approved: "Planilla aprobada.", paid: "Marcada como pagada." };
  return { ok: true, message: msg[status] };
}

export async function deleteRunAction(id: string): Promise<Result> {
  const p = await payroll();
  if ("error" in p) return { ok: false, error: p.error! };
  const { error } = await p.supabase.rpc("payroll_run_delete", { p_run_id: id });
  if (error) return { ok: false, error: clockError(error) };
  refresh();
  return { ok: true, message: "Borrador eliminado." };
}

export type LineInput = {
  unpaid_days: string;
  sick_days_employer: string;
  sick_days_ccss: string;
  overtime_hours: string;
  holiday_days: string;
  bonus: string;
  other_deductions: string;
  note: string;
};
const COUNTS = ["unpaid_days", "sick_days_employer", "sick_days_ccss", "overtime_hours", "holiday_days"] as const;

export async function updateLineAction(id: string, input: LineInput): Promise<Result> {
  const p = await payroll();
  if ("error" in p) return { ok: false, error: p.error! };
  const bonus = money(input.bonus);
  const other = money(input.other_deductions);
  if (bonus === null || other === null) return { ok: false, error: "Revisá los montos: solo números." };
  const counts: Record<string, string> = {};
  for (const k of COUNTS) {
    counts[k] = input[k].trim().replace(",", ".");
    if (counts[k] && !(Number(counts[k]) >= 0)) return { ok: false, error: "Revisá los días y las horas: solo números." };
  }
  const { error } = await p.supabase.rpc("payroll_line_update", {
    p_line_id: id,
    p_data: { ...counts, bonus, other_deductions: other, note: input.note },
  });
  if (error) return { ok: false, error: clockError(error) };
  refresh();
  return { ok: true, message: "Ajuste guardado." };
}
