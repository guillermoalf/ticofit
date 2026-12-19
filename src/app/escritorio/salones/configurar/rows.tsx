"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";

import type { Discipline, Salon } from "@/lib/schedule";
import { deleteStructureAction, saveDisciplineAction, saveSalonAction } from "../actions";

type Result = { ok: true; message: string } | { ok: false; error: string };

const ROW = "flex min-h-14 items-center gap-2 px-4 py-2";
const ICON = "inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full hover:bg-surface-hover disabled:opacity-50";
const FIELD = "rounded-xl border border-border-strong bg-surface px-3 py-2 text-[16px] text-ink outline-none focus:border-primary";

/** Runs a save; true when it worked (the caller then closes its fields). */
function useSave() {
  const router = useRouter();
  return async (fn: () => Promise<Result>) => {
    const res = await fn();
    if (!res.ok) {
      toast.error(res.error);
      return false;
    }
    toast.success(res.message);
    router.refresh();
    return true;
  };
}

function useRun() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return {
    pending,
    run: (fn: () => Promise<Result>, after?: () => void) =>
      start(async () => {
        const res = await fn();
        if (!res.ok) return void toast.error(res.error);
        toast.success(res.message);
        after?.();
        router.refresh();
      }),
  };
}

/**
 * Edits in place: the fields save when focus leaves the row or on Enter;
 * Escape puts the old values back.
 */
function EditRow({
  fields,
  onSave,
  onCancel,
}: {
  fields: { label: string; value: string; width: string; numeric?: boolean }[];
  /** Resolves true when saved; on false the fields stay open to fix. */
  onSave: (values: string[]) => Promise<boolean>;
  onCancel: () => void;
}) {
  const [values, setValues] = useState(fields.map((f) => f.value));
  const ref = useRef<HTMLDivElement>(null);
  const done = useRef(false);
  const finish = (save: boolean) => {
    if (done.current) return;
    done.current = true;
    if (!save || values.every((v, i) => v.trim() === fields[i].value)) return onCancel();
    void onSave(values).then((ok) => {
      if (!ok) done.current = false;
    });
  };
  useEffect(() => ref.current?.querySelector("input")?.focus(), []);
  return (
    <div
      ref={ref}
      className="flex flex-1 items-center gap-2"
      onBlur={(e) => {
        if (!ref.current?.contains(e.relatedTarget as Node | null)) finish(true);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") finish(true);
        if (e.key === "Escape") finish(false);
      }}
    >
      {fields.map((f, i) => (
        <input
          key={f.label}
          aria-label={f.label}
          value={values[i]}
          inputMode={f.numeric ? "numeric" : undefined}
          maxLength={f.numeric ? 3 : 60}
          onChange={(e) => setValues(values.map((v, j) => (j === i ? e.target.value : v)))}
          className={`${FIELD} ${f.width}`}
        />
      ))}
    </div>
  );
}

/** Asks the acting person's PIN, then deletes. */
export function DeleteButton({ kind, id, name }: { kind: "salon" | "discipline"; id: string; name: string }) {
  const { run, pending } = useRun();
  const dialog = useRef<HTMLDialogElement>(null);
  const inputId = useId();
  const [pin, setPin] = useState("");
  const label = kind === "salon" ? `Borrar el salón ${name}` : `Borrar la disciplina ${name}`;
  return (
    <>
      <button
        type="button"
        aria-label={label}
        title="Borrar"
        onClick={() => {
          setPin("");
          dialog.current?.showModal();
        }}
        className={`${ICON} text-[var(--danger)]`}
      >
        <Trash2 size={18} aria-hidden="true" />
      </button>
      <dialog
        ref={dialog}
        aria-label={label}
        className="m-auto w-[min(24rem,94vw)] rounded-2xl border border-border bg-surface p-5 text-ink backdrop:bg-black/40"
      >
        <form
          method="post"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => deleteStructureAction(kind, id, pin), () => dialog.current?.close());
          }}
          className="space-y-4"
        >
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-lg font-semibold">¿Borrar «{name}»?</h2>
            <button type="button" aria-label="Cerrar" onClick={() => dialog.current?.close()} className={ICON}>
              <X size={18} aria-hidden="true" />
            </button>
          </div>
          <p className="text-[15px]">Se borran todas sus clases y su horario. No se puede deshacer.</p>
          <div>
            <label htmlFor={inputId} className="mb-1.5 block text-sm text-muted">
              Tu PIN
            </label>
            <input
              id={inputId}
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={4}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
              className={`${FIELD} w-32 tracking-[0.4em]`}
            />
          </div>
          <button
            type="submit"
            disabled={pending || pin.length !== 4}
            className="cursor-pointer rounded-full bg-[var(--danger)] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
          >
            {pending ? "Borrando…" : "Borrar"}
          </button>
        </form>
      </dialog>
    </>
  );
}

export function SalonItem({ salon }: { salon: Salon }) {
  const save = useSave();
  const [editing, setEditing] = useState(false);
  return (
    <li className={ROW}>
      {editing ? (
        <EditRow
          fields={[{ label: "Nombre del salón", value: salon.name, width: "flex-1" }]}
          onSave={async ([name]) => {
            const ok = await save(() => saveSalonAction(salon.id, salon.sede_id, name));
            if (ok) setEditing(false);
            return ok;
          }}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <>
          <span className="flex-1">{salon.name}</span>
          <button type="button" aria-label={`Editar ${salon.name}`} title="Editar" onClick={() => setEditing(true)} className={ICON}>
            <Pencil size={18} aria-hidden="true" />
          </button>
          <DeleteButton kind="salon" id={salon.id} name={salon.name} />
        </>
      )}
    </li>
  );
}

export function DisciplineItem({ discipline: d }: { discipline: Discipline }) {
  const save = useSave();
  const [editing, setEditing] = useState(false);
  return (
    <li className={ROW}>
      {editing ? (
        <EditRow
          fields={[
            { label: "Nombre de la disciplina", value: d.name, width: "min-w-0 flex-1" },
            { label: "Cupo", value: String(d.default_capacity), width: "w-20", numeric: true },
          ]}
          onSave={async ([name, cupo]) => {
            const ok = await save(() => saveDisciplineAction(d.id, { name, cupo }));
            if (ok) setEditing(false);
            return ok;
          }}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <>
          <span className="flex-1">{d.name}</span>
          <span className="text-sm text-muted tabular-nums">{d.default_capacity} {d.default_capacity === 1 ? "persona" : "personas"}</span>
          <button type="button" aria-label={`Editar ${d.name}`} title="Editar" onClick={() => setEditing(true)} className={ICON}>
            <Pencil size={18} aria-hidden="true" />
          </button>
          <DeleteButton kind="discipline" id={d.id} name={d.name} />
        </>
      )}
    </li>
  );
}

/** The last row of a list: a "+ Agregar…" that turns into the fields. */
export function AddItem({ kind, sedeId }: { kind: "salon" | "discipline"; sedeId?: string }) {
  const save = useSave();
  const [open, setOpen] = useState(false);
  const label = kind === "salon" ? "Agregar salón" : "Agregar disciplina";
  return (
    <li className={ROW}>
      {open ? (
        <EditRow
          fields={
            kind === "salon"
              ? [{ label: "Nombre del salón nuevo", value: "", width: "flex-1" }]
              : [
                  { label: "Nombre de la disciplina nueva", value: "", width: "min-w-0 flex-1" },
                  { label: "Cupo", value: "", width: "w-20", numeric: true },
                ]
          }
          onSave={async ([name, cupo]) => {
            const ok = await save(() =>
              kind === "salon" ? saveSalonAction(null, sedeId!, name) : saveDisciplineAction(null, { name, cupo: cupo ?? "" }),
            );
            if (ok) setOpen(false);
            return ok;
          }}
          onCancel={() => setOpen(false)}
        />
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="inline-flex cursor-pointer items-center gap-2 text-muted hover:text-ink">
          <Plus size={16} aria-hidden="true" />
          {label}
        </button>
      )}
    </li>
  );
}
