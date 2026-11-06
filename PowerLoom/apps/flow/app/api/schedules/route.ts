import { currentVault } from "@/lib/currentVault";
import { loadFlowSchedules } from "@/lib/flowSchedules";

// What the trigger panel of a flow shows, read when it opens and after each change: the flow's schedules.
export async function GET(request: Request) {
  const vault = await currentVault();
  const flowId = new URL(request.url).searchParams.get("flowId") ?? "";
  const schedules = vault ? await loadFlowSchedules(flowId, vault) : [];

  return Response.json(schedules, { headers: { "Cache-Control": "no-store" } });
}
