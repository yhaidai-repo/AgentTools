import type { CapabilityGroup, ToolCatalogRow } from "@powerloom/core";
import type { ToolSection } from "./ToolSection";

/** A capability group on the Tools tab: its tools in the chosen order and their calls in the period. */
export interface CapabilityTools extends CapabilityGroup {
  calls: number;
  tools: ToolCatalogRow[];
  /** The tools again, in the sections the group shows, each sorted like `tools`; empty sections left out. */
  sections: ToolSection[];
}
