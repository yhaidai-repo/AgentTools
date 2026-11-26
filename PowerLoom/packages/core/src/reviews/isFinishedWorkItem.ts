// The Azure DevOps states of finished work (Resolved/Closed in the Agile process, Done/Removed in the others), as BugReopening has them.
export const FINISHED_ADO_STATES = ["Resolved", "Closed", "Done", "Removed"];

// Closed in PowerLoom or finished in Azure DevOps: a fix task leaves it out.
export function isFinishedWorkItem(item: { pipelineStatus: string; adoState: string }): boolean {
  return item.pipelineStatus === "closed" || FINISHED_ADO_STATES.includes(item.adoState);
}
