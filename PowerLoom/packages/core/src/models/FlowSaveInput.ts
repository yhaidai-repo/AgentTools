import type { FlowSchedule, FlowTrigger, MailTriggerFilter } from "@powerloom/db";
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
  /** New mail only: the sender (an address or a domain) and subject ("contains") a mail must match; left out the flow keeps its own. */
  triggerFilter?: MailTriggerFilter | null;
  /** Schedule only: the cron (five fields) and the IANA time zone it is read in; left out the flow keeps its own. */
  schedule?: FlowSchedule | null;
  /** ask or auto, for every execution of the flow; left out or null, the flow keeps its own (ask for a new one). */
  approval?: ApprovalMode | null;
}
