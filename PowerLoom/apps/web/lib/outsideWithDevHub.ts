import type { VaultDevHub } from "@/models/VaultDevHub";
import type { SystemStatus } from "./systemStatus";

type OutsideEntry = SystemStatus["outside"][number];

// "Agents read" lists what agents last read, which says nothing while DevHub is down: a DevHub that doesn't answer shows
// as degraded in place of its old "last read" line, never green. A vault that doesn't use DevHub gets a row only for such a
// line, not a new one (nothing there depends on it). How to start it is said under the rows.
export function outsideWithDevHub(outside: OutsideEntry[], devHub: VaultDevHub | null): OutsideEntry[] {
  const old = outside.find((entry) => entry.component === "devhub");

  if (devHub === null || devHub.state.kind === "running" || (!devHub.isUsed && old === undefined)) {
    return outside;
  }

  const down: OutsideEntry = { component: "devhub", tool: old?.tool ?? "devhub", state: "degraded", detail: devHub.state.headline };

  return [...outside.filter((entry) => entry.component !== "devhub"), down];
}
