"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { createRunAction } from "./actions";

/** A half month nobody has opened yet: opening it creates its draft. */
export function OpenRun({ start, name, dates }: { start: string; name: string; dates: string }) {
  const router = useRouter();
  const [pending, run] = useTransition();
  return (
    <li>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          run(async () => {
            const res = await createRunAction(start);
            if (!res.ok) return void toast.error(res.error);
            router.push(`/escritorio/planilla/${res.id}`);
          })
        }
        className="flex w-full cursor-pointer items-center gap-x-6 px-5 py-4 text-left hover:bg-surface-hover disabled:opacity-60"
      >
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{name}</span>
          <span className="text-sm text-muted">{dates} · Sin hacer</span>
        </span>
        <span aria-hidden="true">→</span>
      </button>
    </li>
  );
}
