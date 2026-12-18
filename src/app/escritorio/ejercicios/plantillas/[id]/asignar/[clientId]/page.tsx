import Link from "next/link";
import { notFound } from "next/navigation";

import { DeskPageHeader } from "@/components/desk/page-header";
import { requireStaff } from "@/lib/staff/context";
import { createClient } from "@/lib/supabase/server";
import { assignTemplateAction } from "../../../../bloques-actions";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Step 2: confirm. The copy becomes the client's current routine; theirs moves to the history. */
export default async function ConfirmarAsignacionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; clientId: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  await requireStaff("routines.write");
  const { id, clientId } = await params;
  const failed = Boolean((await searchParams).error);
  if (!UUID_RE.test(id) || !UUID_RE.test(clientId)) notFound();
  const supabase = await createClient();
  const [{ data: template }, { data: client }, { data: current }] = await Promise.all([
    supabase.from("client_routines").select("name").eq("id", id).is("client_id", null).maybeSingle(),
    supabase.from("clients").select("full_name").eq("id", clientId).maybeSingle(),
    supabase.from("client_routines").select("name").eq("client_id", clientId).order("assigned_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (!template || !client) notFound();

  return (
    <>
      <Link href={`/escritorio/ejercicios/plantillas/${id}/asignar`} className="mb-3 inline-block text-sm text-muted hover:text-ink">
        ← Clientes
      </Link>
      <DeskPageHeader title={client.full_name} />
      <form action={assignTemplateAction.bind(null, id, clientId)} className="max-w-xl space-y-5 rounded-2xl border border-border bg-surface p-5">
        <dl className="space-y-2 text-[15px]">
          <div className="flex gap-2">
            <dt className="w-28 shrink-0 text-muted">Plantilla</dt>
            <dd className="font-semibold">{template.name}</dd>
          </div>
          {current && (
            <div className="flex gap-2">
              <dt className="w-28 shrink-0 text-muted">Reemplaza a</dt>
              <dd className="font-semibold">{current.name}</dd>
            </div>
          )}
        </dl>
        {failed && (
          <p role="alert" className="font-semibold text-[var(--danger)]">
            No se pudo asignar. Probá de nuevo.
          </p>
        )}
        <button type="submit" className="cursor-pointer rounded-full bg-verde-profundo px-6 py-2.5 text-sm font-semibold text-crema-claro">
          Asignar
        </button>
      </form>
    </>
  );
}
