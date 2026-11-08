import { currentVault } from "@/lib/currentVault";
import { loadRunTargets, type RunTargets } from "@/lib/targets";

const NO_TARGETS: RunTargets = { pbis: [], tasks: [], adoActive: false };

// What the Run popover of a flow lists, read when it opens: the vault's PBIs and open tasks.
export async function GET() {
  const vault = await currentVault();
  const targets = vault ? await loadRunTargets(vault) : NO_TARGETS;

  return Response.json(targets, { headers: { "Cache-Control": "no-store" } });
}
