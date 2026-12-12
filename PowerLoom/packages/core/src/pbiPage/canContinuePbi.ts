// Continue shows once there is a plan (or a design from before planning), or once refinement alone made the PBI ready for dev (the chat
// then plans from the refinement); the reason it's disabled comes from the same check the click runs.
export function canContinuePbi(detail: { plan: unknown; design: unknown; pbi: { pipelineStatus: string } }): boolean {
  return Boolean(detail.plan || detail.design) || detail.pbi.pipelineStatus === "ready-for-dev";
}
