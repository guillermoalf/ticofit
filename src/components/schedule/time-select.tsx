/** "05:00" … "22:00", every half hour: classes and hours are never at :05 or :20. */
const HALF_HOURS = Array.from({ length: 35 }, (_, i) => {
  const t = 5 * 60 + i * 30;
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${t % 60 ? "30" : "00"}`;
});

/** "18:30" → "6:30 p. m." */
function label(time: string): string {
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "a. m." : "p. m."}`;
}

/** A time of day picked from a list, "HH:MM" in and out. A saved time off the list stays selectable. */
export function TimeSelect({
  value,
  onChange,
  ...rest
}: { value: string; onChange: (v: string) => void } & Omit<React.ComponentProps<"select">, "value" | "onChange">) {
  const times = !value || HALF_HOURS.includes(value) ? HALF_HOURS : [...HALF_HOURS, value].sort();
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} {...rest}>
      {!value && <option value="">Hora</option>}
      {times.map((t) => (
        <option key={t} value={t}>
          {label(t)}
        </option>
      ))}
    </select>
  );
}
