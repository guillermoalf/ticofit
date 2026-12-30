"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { formatDate } from "@/lib/clients/body";
import { halfOf } from "@/lib/staff/payroll";
import { BUTTON, CONTROL, LABEL } from "../salones/class-form";
import { createRunAction } from "./actions";

/** The day after an ISO date, or before it with -1. */
const shift = (date: string, days: number) => new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);

/** Start a draft: the halves around today that have no payroll yet, the current one first. */
export function NewRun({ today, taken }: { today: string; taken: (readonly [string, string])[] }) {
  const router = useRouter();
  const id = useId();
  const [pending, start] = useTransition();

  const current = halfOf(today);
  const before = [current];
  for (let i = 0; i < 4; i++) before.push(halfOf(shift(before.at(-1)!.start, -1)));
  const options = [...before, halfOf(shift(current.end, 1))].filter((h) => !taken.some(([a, b]) => a <= h.end && b >= h.start));
  const [value, setValue] = useState(options[0]?.start ?? "");
  if (options.length === 0) return null;

  return (
    <form
      method="post"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await createRunAction(value);
          if (!res.ok) return void toast.error(res.error);
          toast.success(res.message);
          router.push(`/escritorio/planilla/${res.id}`);
        });
      }}
      className="mb-6 flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-surface p-4"
    >
      <div>
        <label htmlFor={id} className={LABEL}>
          Quincena
        </label>
        <select id={id} value={value} onChange={(e) => setValue(e.target.value)} className={CONTROL}>
          {options.map((h) => (
            <option key={h.start} value={h.start}>
              {formatDate(h.start)} al {formatDate(h.end)}
            </option>
          ))}
        </select>
      </div>
      <button type="submit" disabled={pending} className={BUTTON}>
        Nueva planilla
      </button>
    </form>
  );
}
