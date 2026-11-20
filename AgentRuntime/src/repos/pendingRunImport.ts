import type { RunRepoRecord } from "../models/RunRepoRecord";

export function pendingRecordsOf(records: RunRepoRecord[], repo: string, branch: string): RunRepoRecord[] {
  return records.filter((record) => record.repo === repo && record.branch === branch && !record.isImported);
}

export function pendingImportMessage(pending: RunRepoRecord[]): string | null {
  if (pending.length === 0) {
    return null;
  }

  const runs = pending.map((record) => record.runId).join(", ");
  const refused = pending.find((record) => record.refusal);
  const reason = refused ? ` (refused: ${refused.refusal})` : "";

  return `${pending.length === 1 ? "run" : "runs"} ${runs}: commits aren't in PowerLoom yet${reason}; what is read is without them.`;
}
