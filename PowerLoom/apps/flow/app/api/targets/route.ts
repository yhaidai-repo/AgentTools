import { configUrl } from "@/lib/configUrl";
import { currentVault } from "@/lib/currentVault";
import { loadRunOptions, type RunOptions } from "@/lib/runOptions";

const NO_TARGETS: RunOptions = { pbis: [], tasks: [], adoActive: false, disabledAgents: [], repos: [], needsRepo: false, settingsHref: `${configUrl()}/settings` };

// What the Run dialog of a flow shows, read when it opens: the vault's PBIs and open tasks, and the flow's disabled agents.
export async function GET(request: Request) {
  const vault = await currentVault();
  const flowId = new URL(request.url).searchParams.get("flowId") ?? "";
  const options = vault ? await loadRunOptions(vault, flowId) : NO_TARGETS;

  return Response.json(options, { headers: { "Cache-Control": "no-store" } });
}
