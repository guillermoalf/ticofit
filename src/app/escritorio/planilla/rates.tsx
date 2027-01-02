"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";

import { InfoTip } from "@/components/ui/info-tip";
import { BUTTON, CONTROL, LABEL } from "../salones/class-form";
import { saveTaxAction, setRateAction, type TaxInput } from "./actions";

export type TaxYear = {
  year: number;
  brackets: { from: number; to: number | null; pct: number }[];
  child_credit: number;
  spouse_credit: number;
};

const PCTS = [
  { key: "ccss_employee_pct", label: "CCSS, parte del trabajador (%)" },
  { key: "banco_popular_pct", label: "Banco Popular, parte del trabajador (%)" },
  { key: "ccss_employer_pct", label: "Cargas del patrono (%)" },
  { key: "vacation_days_per_50_weeks", label: "Días de vacaciones por cada 50 semanas" },
];

/** 9.83 → "9,83" · 1354000 → "1.354.000", as they are written in Costa Rica. */
const decimal = (v: unknown) => (v == null ? "" : String(Number(v)).replace(".", ","));
const money = (v: unknown) => {
  const [int, dec] = decimal(v).split(",");
  return int.replace(/\B(?=(\d{3})+$)/g, ".") + (dec ? `,${dec}` : "");
};
const CELL = "w-full rounded-xl border border-border-strong bg-surface px-2 py-2.5 text-[15px] text-ink outline-none focus:border-primary sm:px-3.5";

/** The rates payroll uses. Drafts take a change when recalculated; approved runs keep theirs. */
export function RatesForm({ rates, taxes, year }: { rates: Record<string, unknown>; taxes: TaxYear[]; year: number }) {
  const router = useRouter();
  const id = useId();
  const [, start] = useTransition();
  const saved = Object.fromEntries(PCTS.map((p) => [p.key, decimal(rates[p.key])]));
  const [pcts, setPcts] = useState(saved);
  const save = (key: string) => {
    if (pcts[key].trim() === saved[key]) return;
    start(async () => {
      const res = await setRateAction(key, pcts[key]);
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.message);
      router.refresh();
    });
  };
  const years = [...new Set([...taxes.map((t) => t.year), year, year + 1])].sort();
  const [shown, setShown] = useState(year);

  return (
    <div className="space-y-8">
      <section className="grid gap-3 rounded-2xl border border-border bg-surface p-4 sm:grid-cols-2">
        {PCTS.map((p) => (
          <div key={p.key}>
            <label htmlFor={`${id}-${p.key}`} className={LABEL}>
              {p.label}
            </label>
            <input
              id={`${id}-${p.key}`}
              inputMode="decimal"
              value={pcts[p.key]}
              onChange={(e) => setPcts({ ...pcts, [p.key]: e.target.value })}
              onBlur={() => save(p.key)}
              className={CONTROL}
            />
          </div>
        ))}
      </section>

      <section className="rounded-2xl border border-border bg-surface p-4">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <p className="font-semibold">
            Impuesto sobre la renta, por mes{" "}
            <InfoTip text="Cada tramo cobra su porcentaje solo sobre la parte del salario que cae dentro de él. «Hasta» vacío = sin límite. Hacienda los cambia cada enero." />
          </p>
          <select aria-label="Año" value={shown} onChange={(e) => setShown(Number(e.target.value))} className={`${CONTROL} max-w-28`}>
            {years.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
        </div>
        <TaxForm key={shown} year={shown} tax={taxes.find((t) => t.year === shown)} />
      </section>
    </div>
  );
}

function TaxForm({ year, tax }: { year: number; tax?: TaxYear }) {
  const router = useRouter();
  const id = useId();
  const [pending, start] = useTransition();
  const [v, setV] = useState<TaxInput>({
    brackets: (tax?.brackets ?? []).map((b) => ({ from: money(b.from), to: money(b.to), pct: decimal(b.pct) })),
    child: tax ? money(tax.child_credit) : "",
    spouse: tax ? money(tax.spouse_credit) : "",
  });
  const setRow = (i: number, patch: Partial<TaxInput["brackets"][number]>) =>
    setV({ ...v, brackets: v.brackets.map((b, j) => (j === i ? { ...b, ...patch } : b)) });

  return (
    <form
      method="post"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await saveTaxAction(year, v);
          if (!res.ok) return void toast.error(res.error);
          toast.success(res.message);
          router.refresh();
        });
      }}
    >
      {v.brackets.length > 0 && (
        <div className="mb-3 grid grid-cols-[1fr_1fr_48px_36px] sm:grid-cols-[1fr_1fr_88px_44px] items-center gap-2 text-sm">
          <span className="text-muted">Desde (₡)</span>
          <span className="text-muted">Hasta (₡)</span>
          <span className="text-muted">%</span>
          <span />
          {v.brackets.map((b, i) => (
            <div key={i} className="contents">
              <input aria-label="Desde" inputMode="decimal" value={b.from} onChange={(e) => setRow(i, { from: e.target.value })} className={CELL} />
              <input aria-label="Hasta" inputMode="decimal" value={b.to} onChange={(e) => setRow(i, { to: e.target.value })} className={CELL} />
              <input aria-label="Porcentaje" inputMode="decimal" value={b.pct} onChange={(e) => setRow(i, { pct: e.target.value })} className={CELL} />
              <button
                type="button"
                aria-label="Quitar tramo"
                onClick={() => setV({ ...v, brackets: v.brackets.filter((_, j) => j !== i) })}
                className="inline-flex h-11 w-full cursor-pointer items-center justify-center rounded-full hover:bg-surface-hover"
              >
                <Trash2 className="size-4" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}
      <button
        type="button"
        onClick={() => setV({ ...v, brackets: [...v.brackets, { from: v.brackets.at(-1)?.to ?? "0", to: "", pct: "" }] })}
        className="mb-5 cursor-pointer rounded-full border border-border-strong px-5 py-2.5 text-sm font-semibold hover:bg-surface-hover"
      >
        + Tramo
      </button>
      <div className="mb-4 grid max-w-md grid-cols-2 gap-3">
        <div>
          <label htmlFor={`${id}-c`} className={LABEL}>
            Crédito por hijo (₡)
          </label>
          <input id={`${id}-c`} inputMode="decimal" value={v.child} onChange={(e) => setV({ ...v, child: e.target.value })} className={CONTROL} />
        </div>
        <div>
          <label htmlFor={`${id}-s`} className={LABEL}>
            Crédito por cónyuge (₡)
          </label>
          <input id={`${id}-s`} inputMode="decimal" value={v.spouse} onChange={(e) => setV({ ...v, spouse: e.target.value })} className={CONTROL} />
        </div>
      </div>
      <button type="submit" disabled={pending} className={BUTTON}>
        Guardar renta {year}
      </button>
    </form>
  );
}
