import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { CancelReservationButton } from "@/components/schedule/cancel-button";
import { RESERVATION_SELECT, ReservationList, isUpcoming, type ReservationItem } from "@/components/schedule/reservation-list";
import { WeekCalendar, addDaysKey, mondayOf, type WeekClass } from "@/components/schedule/week-calendar";
import { todayCR } from "@/lib/clients/body";
import { cancelOwnAction } from "./actions";
import { clientBooking } from "./data";

export const dynamic = "force-dynamic";

function WeekArrow({ to, label, dir }: { to: string | null; label: string; dir: "prev" | "next" }) {
  const cls = "inline-flex size-10 items-center justify-center rounded-full border border-crema-claro/40 text-crema-claro";
  const icon = dir === "prev" ? <ChevronLeft size={18} aria-hidden="true" /> : <ChevronRight size={18} aria-hidden="true" />;
  return to ? (
    <Link href={`/portal/clases?semana=${to}`} aria-label={label} className={`${cls} hover:bg-crema-claro/10`}>
      {icon}
    </Link>
  ) : (
    <span aria-hidden="true" className={`${cls} opacity-30`}>
      {icon}
    </span>
  );
}

/** The client's reservations and the sede's weekly calendar. */
export default async function ClasesPage({ searchParams }: { searchParams: Promise<{ semana?: string }> }) {
  const query = await searchParams;
  const b = await clientBooking();
  if (!b.clientId || !b.sede) {
    return (
      <main className="mx-auto max-w-xl px-5 py-12 sm:px-6">
        <h1 className="font-tf-serif text-[40px] leading-tight">Clases</h1>
        <p className="mt-3 text-[16px] text-muted">Tu cuenta todavía no está ligada a un expediente. Escribinos y lo arreglamos.</p>
      </main>
    );
  }
  // Weeks from this one to the last one that starts within this month, or that is already open to book.
  const today = todayCR();
  const first = mondayOf(today);
  const monthEnd = addDaysKey(`${today.slice(0, 7)}-01`, 40).slice(0, 7) + "-01";
  let last = mondayOf(addDaysKey(today, Math.ceil(b.opensHours / 24)));
  while (addDaysKey(last, 7) < monthEnd) last = addDaysKey(last, 7);
  const asked = query.semana && /^\d{4}-\d{2}-\d{2}$/.test(query.semana) ? mondayOf(query.semana) : first;
  const monday = asked < first ? first : asked > last ? last : asked;
  const [{ data: week }, { data: res }] = await Promise.all([
    b.supabase.rpc("public_week", { p_sede_id: b.sede.id, p_monday: monday }),
    b.supabase.from("class_reservations").select(RESERVATION_SELECT).eq("client_id", b.clientId).eq("status", "booked").order("created_at", { ascending: false }).limit(50),
  ]);
  const now = Date.now();
  const upcoming = ((res ?? []) as unknown as ReservationItem[])
    .filter((r) => isUpcoming(r, now))
    .sort((a, c) => a.class!.starts_at.localeCompare(c.class!.starts_at));
  const open = b.sede.status === "open";

  return (
    <main className="mx-auto max-w-3xl px-5 py-10 sm:px-6 sm:py-12">
      <h1 className="font-tf-serif text-[40px] leading-tight">Clases</h1>
      <p className="mt-2 text-[15px] text-muted">{b.sede.name}</p>

      {!open && <p className="mt-6 rounded-2xl border border-border-strong bg-surface px-5 py-4">Esta sede todavía no recibe reservas.</p>}
      {open && !b.canBook && (
        <p className="mt-6 rounded-2xl border border-border-strong bg-surface px-5 py-4">
          Para reservar, tu membresía tiene que estar al día.{" "}
          <Link href="/portal/pagos" className="font-semibold underline underline-offset-2">
            Subir comprobante
          </Link>
        </p>
      )}

      <section className="mt-8">
        <h2 className="mb-3 text-lg font-semibold">Mis reservas</h2>
        <ReservationList
          items={upcoming}
          empty="No tenés clases reservadas."
          action={(r) => (
            <CancelReservationButton action={cancelOwnAction.bind(null, r.id)} question="¿Cancelar esta reserva?" />
          )}
        />
        {upcoming.length > 0 && b.cutoffHours > 0 && (
          <p className="mt-2 text-sm text-muted">
            Podés cancelar hasta {b.cutoffHours} {b.cutoffHours === 1 ? "hora" : "horas"} antes de la clase.
          </p>
        )}
      </section>

      <section className="mt-10">
        <WeekCalendar
          monday={monday}
          dimPast
          classes={(week ?? []) as WeekClass[]}
          href={(c) => `/portal/clases/clase/${c.class_id}`}
          nav={
            <span className="flex gap-2">
              <WeekArrow to={monday > first ? addDaysKey(monday, -7) : null} label="Semana anterior" dir="prev" />
              <WeekArrow to={addDaysKey(monday, 7) <= last ? addDaysKey(monday, 7) : null} label="Semana siguiente" dir="next" />
            </span>
          }
          labels={{ hora: "Hora", cargando: "Cargando…", vacio: "Sin clases esta semana.", lleno: "Llena" }}
        />
      </section>
    </main>
  );
}
