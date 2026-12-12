// Who started a PBI, as its header words it; `runId` is the agent run to link to.
export interface PbiStarter {
  label: string;
  runId: number | null;
}
