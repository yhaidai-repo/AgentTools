import type { DevHubState } from "@powerloom/core";
import type { SystemStatus } from "./systemStatus";

type OutsideEntry = SystemStatus["outside"][number];

// "Agents read" lists what agents last read, which says nothing while DevHub is down: a DevHub that doesn't answer shows
// as degraded in place of its old "last read" line (or as its own row when agents never read it). How to start it is
// said under the rows.
export function outsideWithDevHub(outside: OutsideEntry[], devHub: DevHubState | null): OutsideEntry[] {
  if (devHub === null || devHub.kind === "running") {
    return outside;
  }

  const down: OutsideEntry = { component: "devhub", tool: outside.find((entry) => entry.component === "devhub")?.tool ?? "devhub", state: "degraded", detail: devHub.headline };
  const others = outside.filter((entry) => entry.component !== "devhub");

  return [...others, down];
}
