import type { FlowTrigger, MailTriggerFilter } from "@powerloom/db";
import type { ApprovalMode } from "./ApprovalMode";
import type { FlowDefinition } from "./FlowDefinition";

// A saved flow as the pages and the API show it (the `flow` row with its definition parsed).
export interface Flow {
  id: string;
  vault: string;
  name: string;
  version: number;
  definition: FlowDefinition;
  /** The sync event that starts the flow; null = started by hand only. A New mail flow (`mail.new`) comes through as that string until the Flow app lists the trigger (item AD, stage 2). */
  trigger: FlowTrigger | null;
  /** New mail only: the flow's sender/subject filter. */
  triggerFilter?: MailTriggerFilter | null;
  /** Whether a person approves before the next step, for every execution of the flow, run by hand or by a trigger. */
  approval: ApprovalMode;
  createdAt: Date;
  updatedAt: Date;
}
