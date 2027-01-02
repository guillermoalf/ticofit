"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { formatDate } from "@/lib/clients/body";
import type { Person } from "@/lib/staff/payroll";
import { cn } from "@/lib/utils";
import { BUTTON, CONTROL, LABEL } from "../salones/class-form";
import { addVacationAction, deleteVacationAction, setOpeningAction } from "./actions";

export type Vacation = { id: string; start_date: string; end_date: string; days: number; note: string | null };

const fmtDays = (n: number) => `${Number(n).toLocaleString("es-CR", { maximumFractionDigits: 1 })} ${Number(n) === 1 ? "día" : "días"}`;
const range = (v: Vacation) =>
  v.start_date === v.end_date ? formatDate(v.start_date) : `${formatDate(v.start_date)} al ${formatDate(v.end_date)}`;
const status = (v: Vacation, today: string) => (v.end_date < today ? "Tomadas" : v.start_date > today ? "Programadas" : "En curso");
const daysBetween = (from: string, to: string) => (from && to ? Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1 : 0);

function useSave() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const save = (fn: () => Promise<{ ok: true; message: string } | { ok: false; error: string }>, after?: () => void) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.message);
      after?.();
      router.refresh();
    });
  return { pending, save };
}

/** One person: days available; expands to the opening balance, new vacations and the history. */
export function VacationRow({ person, vacations, today }: { person: Person; vacations: Vacation[]; today: string }) {
  const [open, setOpen] = useState(false);
  const balance = person.vacation_accrued == null ? null : Number(person.vacation_accrued) - Number(person.vacation_taken);
  // Newest first: the last one not finished is the next.
  const next = vacations.filter((v) => v.end_date >= today).at(-1);

  return (
    <li className="px-5 py-4">
      <div className="flex items-center gap-x-6">
        <div className="min-w-0 flex-1">
          <p className={cn("font-semibold", !person.active && "text-muted line-through")}>{person.full_name}</p>
          {next && (
            <p className="text-sm text-muted">
              {status(next, today)}: {range(next)}
            </p>
          )}
        </div>
        <p className="text-right text-sm">
          <strong className={cn("block text-[16px] tabular-nums", balance != null && balance < 0 && "text-[var(--danger)]")}>
            {balance == null ? "Sin saldo" : fmtDays(balance)}
          </strong>
          {balance != null && <span className="text-muted">disponibles</span>}
        </p>
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-label={`Vacaciones de ${person.full_name}`}
          className="cursor-pointer text-sm font-semibold underline underline-offset-2"
        >
          {open ? "Cerrar" : "Abrir"}
        </button>
      </div>
      {open && (
        <div className="mt-5 grid items-start gap-8 lg:grid-cols-2">
          <div className="space-y-8">
            <Opening person={person} today={today} />
            <NewVacation staffId={person.staff_id} />
          </div>
          <History vacations={vacations} today={today} />
        </div>
      )}
    </li>
  );
}

function Opening({ person, today }: { person: Person; today: string }) {
  const id = useId();
  const { pending, save } = useSave();
  const saved = person.vacation_opening_date;
  const [editing, setEditing] = useState(!saved);
  const [days, setDays] = useState(saved ? String(Number(person.vacation_opening_days)).replace(".", ",") : "");
  const [date, setDate] = useState(saved ?? today);

  return (
    <div>
      <p className="mb-2 font-semibold">Saldo inicial</p>
      {!editing && saved ? (
        <p className="flex items-center gap-2 text-[15px]">
          {fmtDays(Number(person.vacation_opening_days))} al {formatDate(saved)}
          <button
            type="button"
            onClick={() => setEditing(true)}
            aria-label="Cambiar el saldo inicial"
            className="inline-flex size-11 cursor-pointer items-center justify-center rounded-full hover:bg-surface-hover"
          >
            <Pencil className="size-4" aria-hidden="true" />
          </button>
        </p>
      ) : (
        <form
          method="post"
          onSubmit={(e) => {
            e.preventDefault();
            save(
              () => setOpeningAction(person.staff_id, days, date),
              () => setEditing(!days.trim()),
            );
          }}
          className="grid grid-cols-2 gap-3"
        >
          <div>
            <label htmlFor={`${id}-d`} className={LABEL}>
              Días disponibles
            </label>
            <input id={`${id}-d`} inputMode="decimal" value={days} onChange={(e) => setDays(e.target.value)} className={CONTROL} required={!saved} />
          </div>
          <div>
            <label htmlFor={`${id}-f`} className={LABEL}>
              A la fecha
            </label>
            <input id={`${id}-f`} type="date" max={today} value={date} onChange={(e) => setDate(e.target.value)} className={CONTROL} required />
          </div>
          <div className="col-span-2">
            <button type="submit" disabled={pending} className={BUTTON}>
              Guardar saldo
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

function NewVacation({ staffId }: { staffId: string }) {
  const id = useId();
  const { pending, save } = useSave();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [note, setNote] = useState("");
  const days = daysBetween(from, to);

  return (
    <form
      method="post"
      onSubmit={(e) => {
        e.preventDefault();
        save(
          () => addVacationAction(staffId, from, to, note),
          () => {
            setFrom("");
            setTo("");
            setNote("");
          },
        );
      }}
      className="grid grid-cols-2 gap-3"
    >
      <p className="col-span-2 font-semibold">
        Agregar vacaciones
        {days > 0 && <span className="ml-2 font-normal text-muted">{fmtDays(days)}</span>}
      </p>
      <div>
        <label htmlFor={`${id}-s`} className={LABEL}>
          Desde
        </label>
        <input id={`${id}-s`} type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={CONTROL} required />
      </div>
      <div>
        <label htmlFor={`${id}-e`} className={LABEL}>
          Hasta
        </label>
        <input id={`${id}-e`} type="date" min={from || undefined} value={to} onChange={(e) => setTo(e.target.value)} className={CONTROL} required />
      </div>
      <div className="col-span-2">
        <label htmlFor={`${id}-n`} className={LABEL}>
          Nota (opcional)
        </label>
        <input id={`${id}-n`} value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} className={CONTROL} />
      </div>
      <div className="col-span-2">
        <button type="submit" disabled={pending} className={BUTTON}>
          Agregar
        </button>
      </div>
    </form>
  );
}

function History({ vacations, today }: { vacations: Vacation[]; today: string }) {
  const { pending, save } = useSave();
  const [confirming, setConfirming] = useState<string | null>(null);

  return (
    <div>
      <p className="mb-2 font-semibold">Historial</p>
      {vacations.length === 0 ? (
        <p className="text-sm text-muted">Sin vacaciones todavía.</p>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border text-sm">
          {vacations.map((v) => (
            <li key={v.id} className="flex items-center gap-3 py-1.5 pl-3 pr-1">
              <span className="min-w-0 flex-1">
                <span className="block">{range(v)}</span>
                <span className="text-muted">
                  {status(v, today)}
                  {v.note && ` · ${v.note}`}
                </span>
              </span>
              <span className="whitespace-nowrap font-semibold tabular-nums">{fmtDays(v.days)}</span>
              {confirming === v.id ? (
                <span className="flex min-h-11 items-center gap-3 pr-2 font-semibold">
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => save(() => deleteVacationAction(v.id), () => setConfirming(null))}
                    className="cursor-pointer text-[var(--danger)] underline underline-offset-2"
                  >
                    Sí, borrar
                  </button>
                  <button type="button" onClick={() => setConfirming(null)} className="cursor-pointer underline underline-offset-2">
                    No
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirming(v.id)}
                  aria-label={`Borrar vacaciones del ${range(v)}`}
                  className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full hover:bg-surface-hover"
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
