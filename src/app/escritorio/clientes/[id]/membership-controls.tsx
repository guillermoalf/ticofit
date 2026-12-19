"use client";

import { useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { toast } from "sonner";

import type { Overview, Plan } from "@/lib/billing/types";
import { assignPlanAction, reactivateAction, recordCashAction } from "../../pagos-actions";

// Never `text-base`: in this theme it is a colour (--color-base).
const CONTROL =
  "w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-[16px] text-ink outline-none focus:border-primary";
const BUTTON = "cursor-pointer rounded-full bg-verde-profundo px-5 py-2.5 text-sm font-semibold text-crema-claro disabled:opacity-60";
const LINK = "cursor-pointer text-sm font-semibold underline underline-offset-2 disabled:opacity-60";

type Result = { ok: true; message: string } | { ok: false; error: string };

/**
 * The plan card's links: change (or assign) the plan, record cash, reactivate.
 * Each form opens in a small dialog with only the fields it needs; the cash
 * payment is dated the day it's recorded.
 */
export function MembershipControls({
  clientId,
  overview: o,
  plans,
  today,
  canAssign,
  canCash,
}: {
  clientId: string;
  overview: Overview;
  plans: Plan[];
  today: string;
  canAssign: boolean;
  canCash: boolean;
}) {
  const router = useRouter();
  const id = useId();
  const [pending, start] = useTransition();
  const planDialog = useRef<HTMLDialogElement>(null);
  const cashDialog = useRef<HTMLDialogElement>(null);

  const [plan, setPlan] = useState(o.plan_id ?? plans[0]?.id ?? "");
  const [amount, setAmount] = useState(o.price_crc ? String(o.price_crc) : "");
  const [periods, setPeriods] = useState("1");

  const run = (fn: () => Promise<Result>, dialog?: HTMLDialogElement | null) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.message);
      dialog?.close();
      router.refresh();
    });

  const showPlan = canAssign && plans.length > 0;
  const showCash = canCash && o.has_membership;
  const showReactivate = canAssign && o.status === "suspended";
  if (!showPlan && !showCash && !showReactivate) return null;
  const planLabel = o.has_membership ? "Cambiar plan" : "Asignar plan";

  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
      {showPlan && (
        <button type="button" onClick={() => planDialog.current?.showModal()} className={LINK}>
          {planLabel}
        </button>
      )}
      {showCash && (
        <button type="button" onClick={() => cashDialog.current?.showModal()} className={LINK}>
          Pago en efectivo
        </button>
      )}
      {showReactivate && (
        <button type="button" disabled={pending} onClick={() => run(() => reactivateAction(clientId, ""))} className={LINK}>
          Reactivar
        </button>
      )}

      {showPlan && (
        <Dialog dialogRef={planDialog} title={planLabel}>
          <form
            method="post"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => assignPlanAction(clientId, plan, ""), planDialog.current);
            }}
            className="space-y-4"
          >
            <div>
              <label htmlFor={`${id}-plan`} className="mb-1.5 block text-sm text-muted">
                Plan
              </label>
              <select id={`${id}-plan`} value={plan} onChange={(e) => setPlan(e.target.value)} className={CONTROL}>
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <button type="submit" disabled={pending || (o.has_membership && plan === o.plan_id)} className={BUTTON}>
              {planLabel}
            </button>
          </form>
        </Dialog>
      )}

      {showCash && (
        <Dialog dialogRef={cashDialog} title="Pago en efectivo">
          <form
            method="post"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => recordCashAction(clientId, amount, today, periods), cashDialog.current);
            }}
            className="space-y-4"
          >
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor={`${id}-amount`} className="mb-1.5 block text-sm text-muted">
                  Monto (₡)
                </label>
                <input id={`${id}-amount`} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="numeric" className={CONTROL} />
              </div>
              <div>
                <label htmlFor={`${id}-months`} className="mb-1.5 block text-sm text-muted">
                  Meses
                </label>
                <select id={`${id}-months`} value={periods} onChange={(e) => setPeriods(e.target.value)} className={CONTROL}>
                  {Array.from({ length: 12 }, (_, i) => String(i + 1)).map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </div>
            </div>
            <button type="submit" disabled={pending} className={BUTTON}>
              Registrar pago
            </button>
          </form>
        </Dialog>
      )}
    </div>
  );
}

function Dialog({
  dialogRef,
  title,
  children,
}: {
  dialogRef: React.RefObject<HTMLDialogElement | null>;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <dialog
      ref={dialogRef}
      aria-label={title}
      className="m-auto w-[min(26rem,94vw)] rounded-2xl border border-border bg-surface p-5 text-ink backdrop:bg-black/40"
    >
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{title}</h2>
        <button
          type="button"
          aria-label="Cerrar"
          onClick={() => dialogRef.current?.close()}
          className="inline-flex size-9 cursor-pointer items-center justify-center rounded-full hover:bg-surface-hover"
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      {children}
    </dialog>
  );
}
