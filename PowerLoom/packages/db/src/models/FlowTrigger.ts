// The sync events a flow can name as its trigger (`flow.trigger`): new or reopened bugs (one batch per parent PBI), a new PBI (once per
// PBI as it comes into scope: a new assigned ADO Task, a mail import or a new PBI; `ado.newTask` was folded into it on 2026-11-11), a
// pull request newly listed for the user, new comments of other reviewers on a reviewed PR, a mail in a connected mailbox that matches the
// flow's own filter (one event per mail and flow; plan AD). The backend's FlowTriggers spells the same words.
// A draft the draft scan has not seen before is `vault.newDraft` (one event per vault, draft name and capture id; plan AI).
// A flow's own timetable is the `schedule` trigger (its setting: FlowSchedule).
export const FLOW_TRIGGERS = ["ado.newBug", "ado.newPbi", "pr.assigned", "pr.newComment", "mail.new", "vault.newDraft", "schedule"] as const;

export type FlowTrigger = typeof FLOW_TRIGGERS[number];

export const MAIL_TRIGGER = "mail.new" as const;

export const SCHEDULE_TRIGGER = "schedule" as const;

/** The Schedule trigger's setting (`flow.schedule`): `cron` is five fields read on the wall clock of the flow's vault (its Work hours zone, this PC's when none is chosen): a schedule has no zone of its own. */
export interface FlowSchedule {
  cron: string;
}

/** The New mail trigger's setting (`flow.trigger_filter`): `mailbox` is one mailbox's id (empty = any), `sender` an address or a domain, `subject` a case-insensitive "contains"; both, when set, must match; `requireDmarcPass` adds the receiving server's DMARC verdict. */
export interface MailTriggerFilter {
  mailbox?: string | null;
  sender?: string | null;
  subject?: string | null;
  /** Only mail whose receiving server wrote DMARC `pass` (a forged From address fails it). */
  requireDmarcPass?: boolean | null;
}

/** A recorded event can still carry the trigger that was folded into `ado.newPbi`: executions it started keep it as history. */
export type RecordedFlowTrigger = FlowTrigger | "ado.newTask";
