// The sync events a flow can name as its trigger (`flow.trigger`): new or changed bugs (one batch per parent PBI), a new PBI (from
// the mail import or the sync), a new ADO Task in the sync's scope, a pull request newly listed for the user, new comments of other reviewers on a reviewed PR. The backend's
// FlowTriggers spells the same words.
export const FLOW_TRIGGERS = ["ado.newBug", "ado.newPbi", "ado.newTask", "pr.assigned", "pr.newComment"] as const;

export type FlowTrigger = typeof FLOW_TRIGGERS[number];
