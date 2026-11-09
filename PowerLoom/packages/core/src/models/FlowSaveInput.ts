import type { FlowTrigger } from "@powerloom/db";
import type { ApprovalMode } from "./ApprovalMode";
import type { FlowDefinition } from "./FlowDefinition";

// A flow as the Flow app saves it: `id` null for a new one; a changed flow keeps its vault.
export interface FlowSaveInput {
  id: string | null;
  vault: string;
  name: string;
  definition: FlowDefinition;
  /** The sync event that starts the flow; left out or null, the flow keeps its own; "none" takes it away. */
  trigger?: FlowTrigger | "none" | null;
  /** ask or auto, for every execution of the flow; left out or null, the flow keeps its own (ask for a new one). */
  approval?: ApprovalMode | null;
}
