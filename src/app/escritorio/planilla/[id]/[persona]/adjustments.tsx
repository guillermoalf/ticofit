"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { InfoTip } from "@/components/ui/info-tip";
import { hoursLabel } from "@/lib/staff/clock";
import type { Line } from "@/lib/staff/payroll";
import { CONTROL, LABEL } from "../../../salones/class-form";
import { updateLineAction, type LineInput } from "../../actions";

const FIELDS: { key: Exclude<keyof LineInput, "note">; label: string; tip?: string }[] = [
  { key: "overtime_hours", label: "Horas extra", tip: "Se pagan a tiempo y medio." },
  { key: "holiday_days", label: "Feriados trabajados (días)", tip: "Se paga un día adicional por cada uno." },
  { key: "unpaid_days", label: "Días sin pago" },
  { key: "sick_days_employer", label: "Incapacidad, días 1 a 3", tip: "El gimnasio paga la mitad del día, sin rebajos." },
  { key: "sick_days_ccss", label: "Incapacidad, del día 4 en adelante", tip: "Los paga la CCSS." },
  { key: "bonus", label: "Extra (₡)" },
  { key: "other_deductions", label: "Otras deducciones (₡)" },
];

const text = (n: number) => (Number(n) ? String(Number(n)).replace(".", ",") : "");
const number = (s: string) => Number(s.trim().replace(",", ".")) || 0;

/** One person's adjustments while the run is a draft. Each field saves on blur. */
export function Adjustments({ line, clockExtra }: { line: Line; clockExtra: number }) {
  const router = useRouter();
  const id = useId();
  const [pending, start] = useTransition();
  const initial: LineInput = {
    unpaid_days: text(line.unpaid_days),
    sick_days_employer: text(line.sick_days_employer),
    sick_days_ccss: text(line.sick_days_ccss),
    overtime_hours: text(line.overtime_hours),
    holiday_days: text(line.holiday_days),
    bonus: text(line.bonus),
    other_deductions: text(line.other_deductions),
    note: line.note ?? "",
  };
  const [v, setV] = useState(initial);
  const [saved, setSaved] = useState(initial);

  const save = (next: LineInput) => {
    if (JSON.stringify(next) === JSON.stringify(saved)) return;
    start(async () => {
      const res = await updateLineAction(line.id, next);
      if (!res.ok) return void toast.error(res.error);
      setSaved(next);
      toast.success(res.message);
      router.refresh();
    });
  };

  return (
    <div className="grid items-start gap-4 sm:grid-cols-2">
      {FIELDS.map((f) => (
        <div key={f.key}>
          <span className="mb-1.5 flex min-h-6 items-center gap-1 text-sm text-muted">
            <label htmlFor={`${id}-${f.key}`}>{f.label}</label>
            {f.tip && <InfoTip text={f.tip} />}
          </span>
          <input
            id={`${id}-${f.key}`}
            inputMode="decimal"
            value={v[f.key]}
            onChange={(e) => setV({ ...v, [f.key]: e.target.value })}
            onBlur={() => save(v)}
            className={CONTROL}
          />
          {f.key === "overtime_hours" && clockExtra > 0 && number(v.overtime_hours) !== clockExtra && (
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                const next = { ...v, overtime_hours: text(clockExtra) };
                setV(next);
                save(next);
              }}
              className="mt-2 cursor-pointer text-sm font-semibold underline underline-offset-2"
            >
              Usar {hoursLabel(clockExtra)} del reloj
            </button>
          )}
        </div>
      ))}
      <div>
        <label htmlFor={`${id}-n`} className={`${LABEL} min-h-6`}>
          Nota
        </label>
        <input
          id={`${id}-n`}
          value={v.note}
          maxLength={300}
          onChange={(e) => setV({ ...v, note: e.target.value })}
          onBlur={() => save(v)}
          className={CONTROL}
        />
      </div>
    </div>
  );
}
