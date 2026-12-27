import Link from "next/link";

import { cn } from "@/lib/utils";

const TZ = "America/Costa_Rica";
const NOMBRES = ["DOM", "LUN", "MAR", "MIÉ", "JUE", "VIE", "SÁB"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "setiembre", "octubre", "noviembre", "diciembre"];

/** One row of `public_week()`. */
export type WeekClass = {
  /** Null: a past hour of a weekly class, only shown. */
  class_id: string | null;
  starts_at: string;
  ends_at: string;
  discipline_slug: string;
  discipline_name: string;
  coach_name: string | null;
  spots_left: number;
};

/** Monday (YYYY-MM-DD) of the week a Costa Rica day belongs to; Sunday closes its week. */
export function mondayOf(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  const dow = d.getUTCDay();
  const shift = dow === 0 ? -6 : 1 - dow;
  return new Date(d.getTime() + shift * 86_400_000).toISOString().slice(0, 10);
}

export const addDaysKey = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** "21 – 26 de diciembre" or "28 de diciembre – 2 de enero"; up to Sunday when it has classes. */
export function weekLabel(monday: string, sunday = false): string {
  const end = addDaysKey(monday, sunday ? 6 : 5);
  const [, m1, d1] = monday.split("-").map(Number);
  const [, m2, d2] = end.split("-").map(Number);
  return m1 === m2 ? `${d1} – ${d2} de ${MESES[m2 - 1]}` : `${d1} de ${MESES[m1 - 1]} – ${d2} de ${MESES[m2 - 1]}`;
}

const hourKey = (ts: string) =>
  new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" }).format(new Date(ts));
const minutes = (ts: string) => {
  const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .format(new Date(ts))
    .split(":");
  return Number(h) * 60 + Number(m);
};
const weekday = (ts: string) =>
  ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "short" }).format(new Date(ts)));

/**
 * A week as a grid: days across, start times down, each class a pill.
 * `href` gives the link a class opens (null: not clickable, e.g. already past).
 */
export function WeekCalendar({
  monday,
  classes,
  href,
  nav,
  dimPast = false,
  labels,
}: {
  monday: string;
  classes: WeekClass[] | null;
  href: (c: WeekClass) => string | null;
  /** Arrows beside the week's dates (portal only). */
  nav?: React.ReactNode;
  /** Outline the classes already past (portal); the landing shows them like the rest. */
  dimPast?: boolean;
  labels: { hora: string; cargando: string; vacio: string; lleno: string };
}) {
  const list = classes ?? [];
  const days = [1, 2, 3, 4, 5, 6, ...(list.some((c) => weekday(c.starts_at) === 0) ? [0] : [])];
  const dates = days.map((d) => Number(addDaysKey(monday, d === 0 ? 6 : d - 1).slice(8)));
  const rows = [...new Map(list.map((c) => [hourKey(c.starts_at), minutes(c.starts_at)])).entries()].sort((a, b) => a[1] - b[1]);
  const now = Date.now();

  return (
    <div className="rounded-3xl bg-negro-grisaceo p-4 text-crema-claro sm:p-8">
      <div className="mb-5 flex items-center justify-between gap-3">
        <p className="font-tf-serif text-[26px] leading-tight text-lima-claro sm:text-[30px]">{weekLabel(monday, days.includes(0))}</p>
        {nav}
      </div>
      {classes && rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-crema-claro/25 px-6 py-12 text-center font-tf-serif text-[26px]">
          {labels.vacio}
        </p>
      ) : (
        <div className="overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <table className="w-full min-w-[640px] table-fixed border-collapse">
            <thead>
              <tr className="bg-lima-claro text-verde-profundo">
                <th scope="col" className="sticky left-0 z-10 w-[72px] rounded-tl-xl bg-lima-claro py-2.5">
                  <span className="sr-only">{labels.hora}</span>
                </th>
                {days.map((d, i) => (
                  <th key={d} scope="col" className={cn("py-2 text-[13px] font-semibold tracking-[1.6px]", i === days.length - 1 && "rounded-tr-xl")}>
                    {NOMBRES[d]} <span className="font-normal tracking-normal">{dates[i]}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {!classes && (
                <tr>
                  <td colSpan={days.length + 1} className="py-12 text-center text-[15px] text-crema-claro/70">
                    {labels.cargando}
                  </td>
                </tr>
              )}
              {rows.map(([hour]) => (
                <tr key={hour} className="border-b border-crema-claro/15 last:border-b-0">
                  <th scope="row" className="sticky left-0 z-10 border-r border-crema-claro/15 bg-negro-grisaceo py-4 pr-2 text-center align-middle">
                    <span className="block font-tf-serif text-[20px] leading-none text-lima-claro">{hour.split(" ")[0]}</span>
                    <span className="mt-1 block text-[11px] font-semibold tracking-[1.4px] text-lima-claro/80">{hour.split(" ")[1]}</span>
                  </th>
                  {days.map((d) => (
                    <td key={d} className="border-r border-crema-claro/15 px-1.5 py-3 text-center align-middle last:border-r-0">
                      <div className="flex flex-col items-center gap-2.5">
                        {list
                          .filter((c) => weekday(c.starts_at) === d && hourKey(c.starts_at) === hour)
                          .map((c, i) => {
                            const past = Date.parse(c.starts_at) <= now;
                            const full = !past && c.spots_left <= 0;
                            const link = past ? null : href(c);
                            const pill = (
                              <span
                                className={cn(
                                  "inline-block rounded-full px-2.5 py-0.5 text-[12px] leading-tight font-semibold",
                                  full || (past && dimPast) ? "border border-crema-claro/35 text-crema-claro/60" : "bg-lima-claro text-verde-profundo",
                                  link && "transition-colors group-hover:bg-crema-claro",
                                )}
                              >
                                {c.discipline_name}
                              </span>
                            );
                            const body = (
                              <>
                                {pill}
                                {c.coach_name && <span className="text-[11px] text-crema-claro/75">{c.coach_name}</span>}
                                {full && <span className="text-[11px] text-crema-claro/60">{labels.lleno}</span>}
                              </>
                            );
                            const box = cn("flex w-full flex-col items-center gap-1", i > 0 && "border-t border-dashed border-crema-claro/30 pt-2.5");
                            return link ? (
                              <Link key={c.class_id ?? c.starts_at + c.discipline_slug} href={link} className={cn(box, "group rounded-lg")}>
                                {body}
                              </Link>
                            ) : (
                              <div key={c.class_id ?? c.starts_at + c.discipline_slug} className={box}>
                                {body}
                              </div>
                            );
                          })}
                      </div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
