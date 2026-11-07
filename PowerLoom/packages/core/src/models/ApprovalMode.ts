// Whether a person approves a run's output before the next step starts (a flow's mode, chat-mode style): `ask` waits for
// the review the agent hands off, `auto` doesn't.
export const APPROVAL_MODES = ["ask", "auto"] as const;

export type ApprovalMode = typeof APPROVAL_MODES[number];
