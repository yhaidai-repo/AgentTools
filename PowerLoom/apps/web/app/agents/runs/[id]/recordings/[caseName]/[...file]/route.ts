import { isRunInVault } from "@powerloom/core";
import { currentVault } from "@/lib/currentVault";
import { getDb } from "@/lib/db";
import { recordingResponse } from "@/lib/recordingResponse";
import { findRunRecording } from "@/lib/runRecordings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// One file of a run's browser recordings (KI-030): the video plays, a screenshot shows, the trace downloads. Only the
// run's own folder of the recordings volume, by case and file path (`shots/after.png`); a run of another vault is not
// found, as on its page.
export async function GET(request: Request, { params }: { params: Promise<{ id: string; caseName: string; file: string[] }> }) {
  const { id, caseName, file } = await params;
  const runId = Number(id);
  const vault = await currentVault();

  if (!vault || !Number.isInteger(runId) || !(await isRunInVault(getDb(), runId, vault))) {
    return notFound();
  }

  const recording = await findRunRecording(runId, caseName, file);

  return recording ? recordingResponse(recording, request.headers.get("range")) : notFound();
}

function notFound(): Response {
  return new Response("Not found", { status: 404 });
}
