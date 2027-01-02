/** One brand field each; the awning's stripe is the field nudged towards `raya`. */
export const FONDOS = {
  verde: { color: "var(--tf-verde-profundo)", raya: "var(--tf-lima-claro) 9%", claro: false },
  lima: { color: "var(--tf-lima-claro)", raya: "var(--tf-crema-claro) 30%", claro: true },
  celeste: { color: "var(--tf-celeste)", raya: "var(--tf-crema-claro) 16%", claro: true },
} as const;

/** The bar's awning: wide stripes on the field, one scallop per stripe below it. */
export function toldo({ color, raya }: { color: string; raya: string }) {
  const stripe = `color-mix(in srgb, ${raya}, ${color})`;
  const scallop = (c: string) => `radial-gradient(circle at 40px 0, ${c} 39.5px, transparent 40px)`;
  return {
    rayas: { backgroundImage: `repeating-linear-gradient(90deg, ${color} 0 80px, ${stripe} 80px 160px)` },
    ondas: {
      backgroundImage: `${scallop(color)}, ${scallop(stripe)}`,
      backgroundSize: "160px 40px",
      backgroundPosition: "0 0, 80px 0",
      backgroundRepeat: "repeat-x",
    },
  };
}
