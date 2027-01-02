/** Time clock and payroll (migration 0029): shared types, formatting and error text. */

export type TimeEntry = {
  id: string;
  staff_id: string;
  sede_id: string;
  clock_in: string;
  clock_out: string | null;
  source: "pin" | "manual";
  note: string | null;
  updated_by_staff: string | null;
};

/** Hours between two moments, or since `from` while still open. */
export function hoursBetween(from: string, to: string | null, now = Date.now()): number {
  const end = to ? Date.parse(to) : now;
  return Math.max(0, (end - Date.parse(from)) / 3_600_000);
}

/** 7.5 → "7 h 30 min". */
export function hoursLabel(hours: number): string {
  const total = Math.round(hours * 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** ₡600.000 (no decimals unless there are céntimos). */
export function colones(n: number | string | null | undefined): string {
  const v = Number(n ?? 0);
  return new Intl.NumberFormat("es-CR", {
    style: "currency",
    currency: "CRC",
    minimumFractionDigits: Number.isInteger(v) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(v);
}

const ERRORS: Record<string, string> = {
  NOT_ALLOWED: "Tu rol no permite hacer esto.",
  STAFF_NOT_HERE: "Esa persona no trabaja en esa sede.",
  TIME_IN_FUTURE: "La hora no puede ser en el futuro.",
  RUN_EXISTS: "Ya hay una planilla para ese periodo.",
  RUN_NOT_DRAFT: "Esa planilla ya está aprobada: volvela a borrador para cambiarla.",
  RUN_EMPTY: "La planilla no tiene a nadie. Revisá los datos de planilla de cada persona.",
  TOO_MANY_DAYS: "Son más días que los del periodo.",
  NEGATIVE_NET: "Las deducciones pasan de lo que gana.",
  FIRST_HALF_DRAFT: "Aprobá primero la primera quincena de ese mes.",
  SECOND_HALF_DONE: "La segunda quincena de ese mes ya está aprobada: volvela a borrador primero.",
  BAD_TRANSITION: "Ese cambio de estado no se puede hacer.",
  UNKNOWN_RATE: "Esa tarifa no existe.",
  OPENING_IN_FUTURE: "El saldo inicial no puede ser de una fecha futura.",
  OPENING_BEFORE_HIRE: "El saldo inicial no puede ser de antes del ingreso.",
  BAD_VACATION: "Revisá las fechas: el último día va después del primero, hasta 60 días.",
  VACATION_OVERLAP: "Ya tiene vacaciones en esos días.",
  PERIOD_REQUIRED: "Elegí el inicio del periodo.",
};

/** Spanish text for a database error from any 0029 function or table. */
export function clockError(error: { code?: string; message: string } | null | undefined): string {
  if (!error) return "No se pudo guardar. Intentá de nuevo.";
  const code = Object.keys(ERRORS).find((k) => error.message.includes(k));
  if (code) return ERRORS[code];
  if (error.message.includes("staff_time_entries_open_idx")) return "Esa persona ya tiene una entrada sin salida.";
  if (error.message.includes("length_check")) return "Un turno no puede pasar de 16 horas.";
  if (error.message.includes("order_check")) return "La salida tiene que ser después de la entrada.";
  if (error.message.includes("dates_check")) return "La salida no puede ser antes del ingreso.";
  if (error.message.includes("lines_days_check")) return "Revisá los días y las horas: hay algo fuera de rango.";
  if (error.message.includes("iban_check")) return "El IBAN es CR seguido de 20 números.";
  if (error.message.includes("shape_check") || error.message.includes("brackets_check"))
    return "Revisá el valor: hay algo fuera de rango.";
  if (error.code === "42501") return ERRORS.NOT_ALLOWED;
  if (error.code === "23514" || error.code === "22P02" || error.code === "22007" || error.code === "22008")
    return "Hay un valor fuera de rango. Revisalo.";
  return "No se pudo guardar. Intentá de nuevo.";
}

/**
 * The acting employee's open time entry (if any) and the sede names, for the
 * desk's "Tu jornada" card. Staff read their own entries under RLS.
 */
export async function myClock(
  supabase: Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>,
  staffId: string,
) {
  const [{ data: open }, { data: sedes }] = await Promise.all([
    supabase
      .from("staff_time_entries")
      .select("clock_in, sede_id")
      .eq("staff_id", staffId)
      .is("clock_out", null)
      .order("clock_in", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase.from("sedes").select("id, name").order("sort_order"),
  ]);
  return {
    openSince: (open?.clock_in as string | undefined) ?? null,
    openSede: (open?.sede_id as string | undefined) ?? null,
    sedes: (sedes ?? []) as { id: string; name: string }[],
  };
}
