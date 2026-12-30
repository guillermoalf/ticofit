"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileText, Pencil, X } from "lucide-react";
import { toast } from "sonner";

import { InfoTip } from "@/components/ui/info-tip";
import { colones } from "@/lib/staff/clock";
import { earnings, quantityLabel, type Line } from "@/lib/staff/payroll";
import { BUTTON, CONTROL, LABEL } from "../../salones/class-form";
import { updateLineAction, type LineInput } from "../actions";

const ICON = "inline-flex size-11 cursor-pointer items-center justify-center rounded-full hover:bg-surface-hover";

const FIELDS: { key: Exclude<keyof LineInput, "note">; label: string; tip?: string }[] = [
  { key: "unpaid_days", label: "Días sin pago" },
  { key: "sick_days_employer", label: "Incapacidad, días 1 a 3", tip: "El gimnasio paga la mitad del día, sin rebajos." },
  { key: "sick_days_ccss", label: "Incapacidad, del día 4 en adelante", tip: "Los paga la CCSS." },
  { key: "overtime_hours", label: "Horas extra", tip: "Se pagan a tiempo y medio." },
  { key: "holiday_days", label: "Feriados trabajados (días)", tip: "Se paga un día adicional por cada uno." },
  { key: "bonus", label: "Extra (₡)" },
  { key: "other_deductions", label: "Otras deducciones (₡)" },
];

const text = (n: number) => (Number(n) ? String(Number(n)) : "");

/** One person's line: what makes it up, and its adjustments while the run is a draft. */
export function LineRow({ line, name, runId, editable }: { line: Line; name: string; runId: string; editable: boolean }) {
  const router = useRouter();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [v, setV] = useState<LineInput>({
    unpaid_days: text(line.unpaid_days),
    sick_days_employer: text(line.sick_days_employer),
    sick_days_ccss: text(line.sick_days_ccss),
    overtime_hours: text(line.overtime_hours),
    holiday_days: text(line.holiday_days),
    bonus: text(line.bonus),
    other_deductions: text(line.other_deductions),
    note: line.note ?? "",
  });
  const away = [
    Number(line.unpaid_days) > 0 && `${quantityLabel(line.unpaid_days, "monthly")} sin pago`,
    Number(line.sick_days_employer) + Number(line.sick_days_ccss) > 0 &&
      `${quantityLabel(Number(line.sick_days_employer) + Number(line.sick_days_ccss), "monthly")} de incapacidad`,
  ].filter(Boolean);
  const amounts: [string, number][] = [
    ["Bruto", line.gross],
    ...(Number(line.sick_pay) ? ([["Incapacidad", line.sick_pay]] as [string, number][]) : []),
    ["CCSS", line.ccss_employee],
    ["B. Popular", line.banco_popular],
    ["Renta", line.income_tax],
    ["Otras ded.", line.other_deductions],
    ["Neto", line.net],
  ];

  return (
    <li className="px-5 py-4">
      <div className="flex flex-wrap items-start gap-x-6 gap-y-2">
        <div className="min-w-48 flex-1">
          <p className="font-semibold">{name}</p>
          <p className="text-sm text-muted">
            {[...earnings(line).map((c) => `${c.label} ${colones(c.amount)}`), ...away, line.note].filter(Boolean).join(" · ")}
          </p>
        </div>
        <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          {amounts.map(([label, value]) => (
            <div key={label}>
              <dt className="text-muted">{label}</dt>
              <dd className={label === "Neto" ? "font-semibold tabular-nums" : "tabular-nums"}>{colones(value)}</dd>
            </div>
          ))}
        </dl>
        <div className="flex">
          {editable && (
            <button
              type="button"
              onClick={() => setOpen(!open)}
              aria-expanded={open}
              aria-label={open ? `Cerrar ${name}` : `Ajustar ${name}`}
              className={ICON}
            >
              {open ? <X className="size-4" aria-hidden="true" /> : <Pencil className="size-4" aria-hidden="true" />}
            </button>
          )}
          <a href={`/imprimir/planilla/${runId}/${line.staff_id}`} aria-label={`Comprobante de ${name}`} title="Comprobante" className={ICON}>
            <FileText className="size-4" aria-hidden="true" />
          </a>
        </div>
      </div>
      {open && editable && (
        <form
          method="post"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const res = await updateLineAction(line.id, v);
              if (!res.ok) return void toast.error(res.error);
              toast.success(res.message);
              setOpen(false);
              router.refresh();
            });
          }}
          className="mt-4 grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4"
        >
          {FIELDS.map((f) => (
            <div key={f.key}>
              <span className="mb-1.5 flex items-center gap-1 text-sm text-muted">
                <label htmlFor={`${id}-${f.key}`}>{f.label}</label>
                {f.tip && <InfoTip text={f.tip} />}
              </span>
              <input
                id={`${id}-${f.key}`}
                inputMode="decimal"
                value={v[f.key]}
                onChange={(e) => setV({ ...v, [f.key]: e.target.value })}
                className={CONTROL}
              />
            </div>
          ))}
          <div>
            <label htmlFor={`${id}-n`} className={LABEL}>
              Nota
            </label>
            <input id={`${id}-n`} value={v.note} maxLength={300} onChange={(e) => setV({ ...v, note: e.target.value })} className={CONTROL} />
          </div>
          <div className="sm:col-span-2 lg:col-span-4">
            <button type="submit" disabled={pending} className={BUTTON}>
              Guardar ajuste
            </button>
          </div>
        </form>
      )}
    </li>
  );
}
