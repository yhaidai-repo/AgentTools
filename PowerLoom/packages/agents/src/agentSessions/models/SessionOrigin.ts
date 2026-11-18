// Where an agent session comes from: the asking run, its agent's name for the worker's first message, and the vault and PBI its tools read in.
export interface SessionOrigin {
  parentRunId: number;
  askerLabel: string;
  vault: string;
  pbiId: number | null;
}
