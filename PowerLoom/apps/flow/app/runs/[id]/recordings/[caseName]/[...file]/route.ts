import { runRecordingResponse } from "@powerloom/ui/server";
import { currentVault } from "@/lib/currentVault";
import { getDb } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// One file of a run's browser recordings (KI-030), served from the recordings volume.
export async function GET(request: Request, { params }: { params: Promise<{ id: string; caseName: string; file: string[] }> }) {
  const { id, caseName, file } = await params;

  return runRecordingResponse(getDb(), await currentVault(), Number(id), caseName, file, request.headers.get("range"));
}
