// Whether a run waits for a person (a flow's mode, chat-mode style): `ask` waits for the review the agent hands off, for each
// question's answer and for the approval of a call to a flow's worker; `auto` needs no review or approval and takes a question's
// suggested default, so only a question without one waits.
export const APPROVAL_MODES = ["ask", "auto"] as const;

export type ApprovalMode = typeof APPROVAL_MODES[number];
