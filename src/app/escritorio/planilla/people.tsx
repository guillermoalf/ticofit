"use client";

import { useId, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { colones } from "@/lib/staff/clock";
import { PAY_TYPES, type Person } from "@/lib/staff/payroll";
import { cn } from "@/lib/utils";
import { InfoTip } from "@/components/ui/info-tip";
import { BUTTON, CONTROL, LABEL } from "../salones/class-form";
import { saveEmploymentAction, type EmploymentInput } from "./actions";

export type PersonRun = { href: string; name: string; status: string; net: number };

/** One person: pay summary and aguinaldo; expands to edit. */
export function PersonRow({
  person,
  employment,
  runs,
  taxFree,
}: {
  person: Person;
  employment: EmploymentInput;
  runs: PersonRun[];
  /** Monthly salary up to which no income tax is paid. */
  taxFree: number | null;
}) {
  const [open, setOpen] = useState(false);

  return (
    <li className="px-5 py-4">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
        <div className="min-w-0 flex-1">
          <p className={cn("font-semibold", !person.active && "text-muted line-through")}>{person.full_name}</p>
          <p className="text-sm text-muted">
            {person.rate == null
              ? "Sin salario"
              : `${person.job_title ? `${person.job_title} · ` : ""}${PAY_TYPES[person.pay_type ?? "monthly"].label}: ${colones(person.rate)}`}
            {person.rate != null && !person.has_iban && " · falta el IBAN"}
          </p>
        </div>
        <dl className="flex gap-6 text-sm">
          <div>
            <dt className="text-muted">Aguinaldo</dt>
            <dd className="font-semibold tabular-nums">{colones(person.aguinaldo)}</dd>
          </div>
        </dl>
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="cursor-pointer text-sm font-semibold underline underline-offset-2">
          {open ? "Cerrar" : "Editar"}
        </button>
      </div>
      {open && (
        <div className="mt-4 grid gap-6 lg:grid-cols-[3fr_2fr]">
          <EmploymentForm staffId={person.staff_id} initial={employment} taxFree={taxFree} />
          <div>
            {runs.length > 0 && (
              <div>
                <p className="mb-2 font-semibold">Planillas</p>
                <ul className="divide-y divide-border rounded-xl border border-border text-sm">
                  {runs.map((r) => (
                    <li key={r.href}>
                      <Link href={r.href} className="flex items-center justify-between gap-3 px-3 py-2.5 hover:bg-surface-hover">
                        <span>
                          {r.name} <span className="text-muted">· {r.status}</span>
                        </span>
                        <span className="font-semibold tabular-nums">{colones(r.net)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

/** "600.000,50" or "600000.5" → 600000.5, as the server reads it. */
function amount(raw: string): number {
  const s = raw.trim().replace(/\s|₡/g, "");
  return Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : /^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, "") : s) || 0;
}

function EmploymentForm({ staffId, initial, taxFree }: { staffId: string; initial: EmploymentInput; taxFree: number | null }) {
  const router = useRouter();
  const id = useId();
  const [v, setV] = useState(initial);
  const [pending, start] = useTransition();
  const set = (patch: Partial<EmploymentInput>) => setV((o) => ({ ...o, ...patch }));
  // Children and spouse only lower the income tax: shown when the salary pays it.
  const taxed = taxFree == null || amount(v.rate) > taxFree;

  return (
    <form
      method="post"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await saveEmploymentAction(staffId, v);
          if (!res.ok) return void toast.error(res.error);
          toast.success(res.message);
          router.refresh();
        });
      }}
      className="grid gap-3 sm:grid-cols-2"
    >
      <div>
        <label htmlFor={`${id}-c`} className={LABEL}>
          Cédula
        </label>
        <input id={`${id}-c`} value={v.cedula} onChange={(e) => set({ cedula: e.target.value })} className={CONTROL} autoComplete="off" />
      </div>
      <div>
        <label htmlFor={`${id}-j`} className={LABEL}>
          Puesto
        </label>
        <input id={`${id}-j`} value={v.job_title} onChange={(e) => set({ job_title: e.target.value })} className={CONTROL} />
      </div>
      <div>
        <label htmlFor={`${id}-h`} className={LABEL}>
          Fecha de ingreso
        </label>
        <input id={`${id}-h`} type="date" value={v.hire_date} onChange={(e) => set({ hire_date: e.target.value })} className={CONTROL} />
      </div>
      <div>
        <label htmlFor={`${id}-i`} className={LABEL}>
          IBAN
        </label>
        <input
          id={`${id}-i`}
          value={v.iban}
          onChange={(e) => set({ iban: e.target.value })}
          placeholder="CR00 0000 0000 0000 0000 00"
          className={CONTROL}
          autoComplete="off"
        />
      </div>
      <div>
        <label htmlFor={`${id}-r`} className={LABEL}>
          {PAY_TYPES.monthly.rate}
        </label>
        <input id={`${id}-r`} inputMode="decimal" value={v.rate} onChange={(e) => set({ rate: e.target.value })} className={CONTROL} />
      </div>
      <div>
        <label htmlFor={`${id}-e`} className={LABEL}>
          Fecha de salida
        </label>
        <input id={`${id}-e`} type="date" value={v.end_date} onChange={(e) => set({ end_date: e.target.value })} className={CONTROL} />
      </div>
      <div>
        <span className="mb-1.5 flex items-center gap-1 text-sm text-muted">
          <label htmlFor={`${id}-a`}>Ganado antes del sistema (₡)</label>
          <InfoTip text="Salario bruto desde el 1 de diciembre que se pagó fuera del sistema. Suma para el aguinaldo." />
        </span>
        <input
          id={`${id}-a`}
          inputMode="decimal"
          value={v.aguinaldo_opening}
          onChange={(e) => set({ aguinaldo_opening: e.target.value })}
          className={CONTROL}
        />
      </div>
      {taxed && (
        <div className="flex items-end gap-4">
          <div className="w-24">
            <span className="mb-1.5 flex items-center gap-1 text-sm text-muted">
              <label htmlFor={`${id}-k`}>Hijos</label>
              <InfoTip text="Rebajan el impuesto sobre la renta de quien paga." />
            </span>
            <input id={`${id}-k`} inputMode="numeric" value={v.children} onChange={(e) => set({ children: e.target.value })} className={CONTROL} />
          </div>
          <label className="flex min-h-12 cursor-pointer items-center gap-2 text-[15px]">
            <input type="checkbox" checked={v.spouse_credit} onChange={(e) => set({ spouse_credit: e.target.checked })} className="size-5" />
            Cónyuge
          </label>
        </div>
      )}
      <div className="sm:col-span-2">
        <button type="submit" disabled={pending} className={BUTTON}>
          Guardar datos de planilla
        </button>
      </div>
    </form>
  );
}
