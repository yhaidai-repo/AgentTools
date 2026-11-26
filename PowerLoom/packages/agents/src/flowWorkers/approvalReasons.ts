export const NOBODY_ASKED_REASON = "the flow execution was cancelled, so nobody was asked";

/** Why a call to a worker waits, as the agent reads it. */
export function waitingReason(questionId: string): string {
  return `the user must approve it first (asked in ${questionId}). Nothing was sent. Stop that piece of work: this task runs again once the question is answered`;
}

export function rejectedReason(questionId: string): string {
  return `the user did not approve it for this flow run (${questionId})`;
}
