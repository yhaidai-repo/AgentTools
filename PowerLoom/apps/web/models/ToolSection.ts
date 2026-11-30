import type { ToolCatalogRow } from "@powerloom/core";

/** A run of a group's tools under one light sub-heading; a group without sections has one with no title. */
export interface ToolSection {
  title: string | null;
  tools: ToolCatalogRow[];
}
