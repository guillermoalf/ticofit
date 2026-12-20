import Link from "next/link";
import { notFound } from "next/navigation";

import { CancelReservationButton } from "@/components/schedule/cancel-button";
import { crTime, dayLabel, spotsLeft, type Slot } from "@/lib/schedule";
import { cancelOwnAction } from "../../actions";
import { BookButton } from "../../book-button";
import { clientBooking } from "../../data";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** One class, opened from the calendar (portal or landing): book it or cancel. */
export default async function ClassPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const b = await clientBooking();
  if (!b.sede) notFound();
  const { data: row } = await b.supabase.from("classes").select("sede_id, starts_at").eq("id", id).maybeSingle();
  if (!row || row.sede_id !== b.sede.id) notFound();
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Costa_Rica" }).format(new Date(row.starts_at));
  const { data: slots } = await b.supabase.rpc("class_slots", { p_sede_id: b.sede.id, p_day: day });
  const s = ((slots ?? []) as Slot[]).find((x) => x.class_id === id);
  if (!s) notFound();

  const now = Date.now();
  const starts = Date.parse(s.starts_at);
  const opens = starts - b.opensHours * 3_600_000;
  const left = spotsLeft(s);
  const opensLabel = `${dayLabel(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Costa_Rica" }).format(new Date(opens)))}, ${crTime(new Date(opens).toISOString())}`;

  let action: React.ReactNode;
  if (s.status !== "scheduled") action = <p className="text-muted">Esta clase se canceló.</p>;
  else if (s.my_reservation_id)
    action =
      starts > now ? (
        <div className="flex flex-wrap items-center gap-4">
          <p className="font-semibold">Tenés tu espacio.</p>
          <CancelReservationButton action={cancelOwnAction.bind(null, s.my_reservation_id)} question={`¿Cancelar tu espacio en ${s.discipline_name}?`} />
        </div>
      ) : (
        <p className="font-semibold">Tenés tu espacio.</p>
      );
  else if (starts <= now) action = <p className="text-muted">Esta clase ya empezó.</p>;
  else if (b.sede.status !== "open") action = <p className="text-muted">Esta sede todavía no recibe reservas.</p>;
  else if (!b.canBook)
    action = (
      <p>
        Para reservar, tu membresía tiene que estar al día.{" "}
        <Link href="/portal/pagos" className="font-semibold underline underline-offset-2">
          Subir comprobante
        </Link>
      </p>
    );
  else if (left === 0) action = <p className="text-muted">Llena.</p>;
  else if (opens > now) action = <p className="text-muted">La reserva abre el {opensLabel}.</p>;
  else action = <BookButton classId={s.class_id} label={s.discipline_name} />;

  return (
    <main className="mx-auto max-w-xl px-5 py-10 sm:px-6 sm:py-12">
      <p className="mb-2 text-sm">
        <Link href="/portal/clases" className="font-semibold underline underline-offset-2">
          ← Clases
        </Link>
      </p>
      <h1 className="font-tf-serif text-[40px] leading-tight">{s.discipline_name}</h1>
      <dl className="mt-6 divide-y divide-border rounded-2xl border border-border bg-surface">
        {[
          ["Día", dayLabel(day)],
          ["Hora", `${crTime(s.starts_at)} a ${crTime(s.ends_at)}`],
          ["Salón", s.salon_name],
          ["Coach", s.coach_name],
          ["Espacios", s.status === "scheduled" ? String(left) : null],
        ]
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 px-5 py-3.5">
              <dt className="text-muted">{k}</dt>
              <dd className="font-semibold">{v}</dd>
            </div>
          ))}
      </dl>
      <div className="mt-6">{action}</div>
    </main>
  );
}
