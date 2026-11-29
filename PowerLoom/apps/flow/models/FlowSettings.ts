import type { FlowSchedule, FlowTrigger, MailTriggerFilter } from "@powerloom/db/src/models/FlowTrigger";
import type { ApprovalMode } from "@powerloom/core/src/models/ApprovalMode";

/** What a flow is besides its canvas (user decision 2026-11-09): the sync event that starts it, and whether a person approves each execution's steps. */
export interface FlowSettings {
  /** Null: started by hand only. */
  trigger: FlowTrigger | null;
  approval: ApprovalMode;
  /** New mail only (plan AD): which mailbox, sender and subject start the flow; null for any other trigger. */
  triggerFilter: MailTriggerFilter | null;
  /** Schedule only: the cron and the time zone it is read in; null for any other trigger. */
  schedule: FlowSchedule | null;
}
