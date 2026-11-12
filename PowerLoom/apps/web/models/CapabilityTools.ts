import type { CapabilityGroup, ToolCatalogRow } from "@powerloom/core";

/** A capability group on the Tools tab: its tools in the chosen order and their calls in the period. */
export interface CapabilityTools extends CapabilityGroup {
  calls: number;
  tools: ToolCatalogRow[];
}
