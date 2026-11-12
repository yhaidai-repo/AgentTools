// The sync events a flow can name as its trigger (`flow.trigger`): new or reopened bugs (one batch per parent PBI), a new PBI (once per
// PBI as it comes into scope: a new assigned ADO Task, a mail import or a new PBI; `ado.newTask` was folded into it on 2026-11-11), a
// pull request newly listed for the user, new comments of other reviewers on a reviewed PR. The backend's FlowTriggers spells the same words.
export const FLOW_TRIGGERS = ["ado.newBug", "ado.newPbi", "pr.assigned", "pr.newComment"] as const;

export type FlowTrigger = typeof FLOW_TRIGGERS[number];

/** A mail in a connected mailbox that matches the flow's own sender/subject filter (one event per mail and flow; plan AD). The Flow app offers it in stage 2. */
export const MAIL_TRIGGER = "mail.new" as const;

/** Every trigger the backend accepts: the Flow app's choices and New mail, which the API and MCP set (with `triggerFilter`) until the Flow app's menu has it. */
export const ALL_FLOW_TRIGGERS = [...FLOW_TRIGGERS, MAIL_TRIGGER] as const;

export type AnyFlowTrigger = typeof ALL_FLOW_TRIGGERS[number];

/** The New mail trigger's setting (`flow.trigger_filter`): `sender` is an address or a domain, `subject` a case-insensitive "contains"; both, when set, must match; `requireDmarcPass` adds the receiving server's DMARC verdict. */
export interface MailTriggerFilter {
  sender?: string | null;
  subject?: string | null;
  /** Only mail whose receiving server wrote DMARC `pass` (a forged From address fails it). */
  requireDmarcPass?: boolean | null;
}

/** A recorded event can still carry the trigger that was folded into `ado.newPbi`: executions it started keep it as history. */
export type RecordedFlowTrigger = FlowTrigger | "ado.newTask";
