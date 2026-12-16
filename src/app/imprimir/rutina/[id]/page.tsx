import { notFound, redirect } from "next/navigation";
import QRCode from "qrcode";

import { RoutineView, ValidityNote } from "@/components/routines/routine-view";
import { appCssVars } from "@/config/brand";
import { formatDate, todayCR } from "@/lib/clients/body";
import { displaySerif } from "@/lib/fonts";
import { requireProfile } from "@/lib/portal";
import { groupBlocks, loadBlocks, type Block, type BlockVideo } from "@/lib/routines/blocks";
import { exerciseVideo, type Exercise } from "@/lib/routines/library";
import { loadRoutine, routineExercises } from "@/lib/routines/server";
import { getStaff, isDeskRole } from "@/lib/staff/context";
import { createClient } from "@/lib/supabase/server";
import { PrintButton } from "./print-button";

export const dynamic = "force-dynamic";
export const metadata = { title: "Rutina" };

const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * Printable routine ("Guardar como PDF" from the print dialog). Shared by the
 * desk and the client portal: RLS decides who sees it — staff of the client's
 * sede, or the client themself while it is their current routine.
 */
export default async function PrintRoutinePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { userId, profile } = await requireProfile();
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const supabase = await createClient();

  let back = "/portal/rutina";
  if (isDeskRole(profile.role)) {
    if (!(await getStaff())) redirect("/bloqueo");
  } else if (profile.role === "client") {
    const { data: file } = await supabase
      .from("clients")
      .select("id")
      .eq("user_id", userId)
      .maybeSingle();
    const { data: overview } = file
      ? await supabase
          .from("membership_overview")
          .select("status")
          .eq("client_id", file.id)
          .maybeSingle()
      : { data: null };
    if (overview?.status === "suspended") redirect("/portal/rutina");
  }

  const routine = await loadRoutine(supabase, id);
  if (!routine || !routine.client_id) notFound();
  if (isDeskRole(profile.role))
    back = `/escritorio/clientes/${routine.client_id}?tab=rutina`;
  const blockData = routine.structure === "bloques" ? await loadBlocks(supabase, routine.id) : null;
  const [exercises, { data: client }] = await Promise.all([
    blockData
      ? Promise.resolve(new Map<string, Exercise>(blockData.videos.map((v) => [v.exercise.id, v.exercise])))
      : routineExercises(supabase, routine),
    supabase
      .from("clients")
      .select("full_name")
      .eq("id", routine.client_id)
      .maybeSingle(),
  ]);

  // One QR per exercise video, so the paper routine still links to the demo.
  const qrs = new Map<string, string>();
  await Promise.all(
    [...exercises.values()].map(async (ex) => {
      const video = exerciseVideo(ex);
      if (video)
        qrs.set(
          ex.id,
          await QRCode.toString(video.url, {
            type: "svg",
            margin: 0,
            errorCorrectionLevel: "M",
          }),
        );
    }),
  );

  return (
    <div
      style={appCssVars()}
      className={`${displaySerif.variable} min-h-screen bg-base text-ink print:bg-white`}
    >
      <main className="mx-auto max-w-3xl px-5 py-8 print:max-w-none print:p-0">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <a href={back} className="text-sm text-muted hover:text-ink">
            ← Volver
          </a>
          <PrintButton />
        </div>
        <header className="mb-5 border-b border-border pb-4">
          <p className="text-sm text-muted">ticofit wellness club</p>
          <h1 className="font-tf-serif text-[34px] leading-tight">
            {routine.name}
          </h1>
          <p className="text-[15px]">
            {client?.full_name}
            {routine.valid_from &&
              ` · desde el ${formatDate(routine.valid_from)}`}
          </p>
          <ValidityNote routine={routine} today={todayCR()} audience="client" />
        </header>
        {blockData ? (
          <PrintBlocks {...blockData} notes={routine.notes} qrs={qrs} />
        ) : (
          <RoutineView routine={routine} exercises={exercises} qrs={qrs} print />
        )}
      </main>
    </div>
  );
}

/** A routine by blocks on paper: every day open, each block's text, a QR per video. */
function PrintBlocks({
  blocks,
  videos,
  notes,
  qrs,
}: {
  blocks: Block[];
  videos: BlockVideo[];
  notes: string | null;
  qrs: Map<string, string>;
}) {
  return (
    <div className="space-y-6">
      {notes && <p className="text-[15px] whitespace-pre-line">{notes}</p>}
      {groupBlocks(blocks, videos).map((day) => (
        <section key={day.label} className="break-inside-avoid-page">
          <h2 className="mb-2 border-b border-border pb-1 text-xl font-semibold">{day.label}</h2>
          {day.blocks.map(({ block, videos: vs }) => (
            <div key={block.id} className="mb-4 break-inside-avoid">
              {block.name.trim() && <h3 className="font-semibold">{block.name}</h3>}
              {block.free_text?.trim() && <p className="text-[15px] leading-relaxed whitespace-pre-wrap">{block.free_text}</p>}
              {vs.length > 0 && (
                <ul className="mt-2 flex flex-wrap gap-4">
                  {vs.map((v) => (
                    <li key={v.id} className="flex items-center gap-2 text-sm">
                      {qrs.get(v.exercise.id) && (
                        <span
                          aria-hidden="true"
                          className="block size-14 shrink-0 [&_svg]:h-full [&_svg]:w-full"
                          dangerouslySetInnerHTML={{ __html: qrs.get(v.exercise.id)! }}
                        />
                      )}
                      <span>{v.exercise.name}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
