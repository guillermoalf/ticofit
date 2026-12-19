import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";

import { ReceiptBadge, StatusBadge } from "@/components/billing/status-badge";
import { OwnerDelete } from "@/components/desk/owner-delete";
import { InfoTip } from "@/components/ui/info-tip";
import { formatDate, formatMoment, todayCR } from "@/lib/clients/body";
import { signReceiptUrls } from "@/lib/billing/signed-urls";
import { formatCRC, type Overview, type Payment, type Plan, type Receipt } from "@/lib/billing/types";
import type { Client } from "@/lib/clients/types";
import { can, type StaffContext } from "@/lib/staff/permissions";
import { createClient } from "@/lib/supabase/server";
import { MembershipControls } from "./membership-controls";

type ReceiptRow = Receipt & { reviewed_by_staff: string | null };

const TH = "px-4 py-2.5 text-left text-xs font-semibold tracking-[0.6px] text-muted uppercase";
const TD = "px-4 py-2.5 whitespace-nowrap";

/** What a desk needs here: the plan and its status, the receipts and the payments. */
export async function MembershipTab({ client, staff }: { client: Client; staff: StaffContext }) {
  const supabase = await createClient();
  const [{ data: overview, error }, { data: plans }, { data: receipts }, { data: payments }, { data: people }] = await Promise.all([
    supabase.from("membership_overview").select("*").eq("client_id", client.id).maybeSingle<Overview>(),
    supabase.from("plans").select("*").eq("sede_id", client.sede_id).eq("kind", "membership").eq("active", true).order("sort_order"),
    supabase.from("payment_receipts").select("*").eq("client_id", client.id).order("created_at", { ascending: false }).limit(48),
    supabase.from("payments").select("*").eq("client_id", client.id).order("paid_on", { ascending: false }).limit(48),
    supabase.from("staff").select("id, full_name"),
  ]);
  if (error || !overview) {
    return (
      <p role="alert" className="font-semibold text-[var(--danger)]">
        No se pudo cargar la membresía. Recargá la página.
      </p>
    );
  }

  const names = Object.fromEntries((people ?? []).map((p) => [p.id as string, p.full_name as string]));
  const list = (receipts ?? []) as ReceiptRow[];
  const urls = await signReceiptUrls(list.map((r) => r.file_path));
  const pays = (payments ?? []) as Payment[];
  const canDelete = can(staff, "data.delete");
  const today = todayCR();
  const o = overview;

  const until = !o.has_membership
    ? null
    : o.status !== "active"
      ? `Venció el ${formatDate(o.due_date!)}${o.days_overdue > 0 ? ` · ${o.days_overdue} ${o.days_overdue === 1 ? "día" : "días"} de atraso` : ""}`
      : o.due_date === today
        ? "Vence hoy"
        : `Pagado hasta el ${formatDate(o.paid_through!)}`;

  return (
    <div className="max-w-4xl space-y-4">
      <Card title="Plan" open aside={<StatusBadge status={o.has_membership ? o.status : "none"} />}>
        <div className="space-y-4 px-4 py-4">
          <div>
            <p className="text-xl font-semibold">{o.has_membership ? o.plan_name : "Sin plan"}</p>
            {until && <p className="text-[15px] text-muted">{until}</p>}
            {o.status === "suspended" && (
              <p className="mt-2 text-[15px] font-semibold text-[var(--danger)]">Rutina bloqueada y sin reservas.</p>
            )}
            {o.status === "overdue" && o.reactivated_until && o.reactivated_until >= today && (
              <p className="mt-1 text-sm text-muted">Reactivado hasta el {formatDate(o.reactivated_until)}.</p>
            )}
          </div>
          <MembershipControls
            // Remount after every change so the dialogs start from the saved state.
            key={[o.plan_id, o.start_date, o.periods_paid, o.reactivated_until].join("|")}
            clientId={client.id}
            overview={o}
            plans={(plans ?? []) as Plan[]}
            today={today}
            canAssign={can(staff, "memberships.write")}
            canCash={can(staff, "payments.cash")}
          />
        </div>
      </Card>

      <Card title="Comprobantes" count={list.length}>
        {list.length ? (
          <Table head={["Subido", "Comprobante", "Estado", "Revisó", ""]}>
            {list.map((r) => (
              <tr key={r.id}>
                <td className={TD}>{formatMoment(r.created_at)}</td>
                <td className={TD}>
                  {urls[r.file_path] ? (
                    <a href={urls[r.file_path]} target="_blank" rel="noreferrer" className="font-semibold underline underline-offset-2">
                      Ver
                    </a>
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </td>
                <td className={TD}>
                  <span className="inline-flex items-center gap-1.5">
                    <ReceiptBadge status={r.status} />
                    {r.status === "rejected" && r.reject_reason && <InfoTip text={r.reject_reason} />}
                  </span>
                </td>
                <td className={TD}>{(r.reviewed_by_staff && names[r.reviewed_by_staff]) || <span className="text-muted">—</span>}</td>
                <td className="px-2 py-1 text-right">
                  {canDelete && (
                    <OwnerDelete
                      kind="receipt"
                      id={r.id}
                      icon
                      label="Borrar comprobante"
                      question={r.status === "approved" ? "¿Borrar el comprobante y el pago que generó?" : "¿Borrar este comprobante?"}
                      done="Comprobante borrado."
                    />
                  )}
                </td>
              </tr>
            ))}
          </Table>
        ) : (
          <Empty>Sin comprobantes.</Empty>
        )}
      </Card>

      <Card title="Pagos" count={pays.length}>
        {pays.length ? (
          <Table head={["Fecha", "Monto", "Meses", "Forma", "Registró", ""]}>
            {pays.map((p) => (
              <tr key={p.id}>
                <td className={TD}>{formatDate(p.paid_on)}</td>
                <td className={`${TD} tabular-nums`}>{formatCRC(p.amount_crc)}</td>
                <td className={`${TD} tabular-nums`}>{p.periods}</td>
                <td className={TD}>{p.method === "cash" ? "Efectivo" : "Comprobante"}</td>
                <td className={TD}>{(p.recorded_by_staff && names[p.recorded_by_staff]) || <span className="text-muted">—</span>}</td>
                <td className="px-2 py-1 text-right">
                  {canDelete && (
                    <OwnerDelete
                      kind="payment"
                      id={p.id}
                      icon
                      label="Borrar pago"
                      question={
                        p.method === "receipt"
                          ? "¿Borrar este pago? Se le restan los meses y el comprobante vuelve a pendiente."
                          : `¿Borrar este pago? Se le ${p.periods === 1 ? "resta 1 mes" : `restan ${p.periods} meses`} a la membresía.`
                      }
                      done="Pago borrado."
                    />
                  )}
                </td>
              </tr>
            ))}
          </Table>
        ) : (
          <Empty>Sin pagos.</Empty>
        )}
      </Card>
    </div>
  );
}

function Card({
  title,
  count,
  aside,
  open = false,
  children,
}: {
  title: string;
  count?: number;
  aside?: ReactNode;
  open?: boolean;
  children: ReactNode;
}) {
  return (
    <details open={open} className="group/card rounded-2xl border border-border bg-surface">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3.5 [&::-webkit-details-marker]:hidden">
        <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-muted transition-transform group-open/card:rotate-90" />
        <h2 className="text-lg font-semibold">
          {title}
          {count !== undefined && <span className="ml-1.5 font-normal text-muted">({count})</span>}
        </h2>
        {aside && <span className="ml-auto">{aside}</span>}
      </summary>
      <div className="border-t border-border">{children}</div>
    </details>
  );
}

function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[15px]">
        <thead>
          <tr className="border-b border-border">
            {head.map((h, i) => (
              <th key={i} scope="col" className={TH}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">{children}</tbody>
      </table>
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="px-4 py-4 text-[15px] text-muted">{children}</p>;
}
