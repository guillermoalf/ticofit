"use client";

import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { createBlockTemplateAction } from "../../bloques-actions";

/** Names a new block template; the server then opens its editor. */
export function BlockTemplateForm() {
  const id = useId();
  const [name, setName] = useState("");
  const [pending, start] = useTransition();
  return (
    <form
      method="post"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData();
        data.set("name", name);
        start(async () => {
          const res = await createBlockTemplateAction(data);
          if (res && !res.ok) toast.error(res.error);
        });
      }}
      className="flex max-w-xl flex-wrap items-end gap-3 rounded-2xl border border-border bg-surface p-4"
    >
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="mb-1.5 block text-sm text-muted">
          Nombre de la plantilla
        </label>
        <input
          id={id}
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          maxLength={80}
          placeholder="Ej. Funcional principiantes"
          className="w-full rounded-xl border border-border-strong bg-surface px-3 py-2.5 text-[16px] text-ink outline-none focus:border-primary"
        />
      </div>
      <button type="submit" disabled={pending} className="cursor-pointer rounded-full bg-verde-profundo px-5 py-2.5 text-sm font-semibold text-crema-claro disabled:opacity-60">
        {pending ? "Creando…" : "Crear y armar bloques"}
      </button>
    </form>
  );
}
