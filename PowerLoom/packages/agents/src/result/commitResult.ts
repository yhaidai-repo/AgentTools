import { commitRunOutputs } from "../outputs/commitRunOutputs";
import type { RunStep } from "../outputs/models/RunStep";
import type { ResultDraft } from "./models/ResultDraft";

export interface ResultTarget {
  runId: number;
  /** Null for an agent session's answer: it has no task. */
  taskId: string | null;
  pbiId: number | null;
  agent: string;
}

// Writes the run's result, when it recorded one, as a new row: a task's earlier results stay as its history.
// Returns the run output line that names it.
export async function commitResult(powerloomUrl: string, step: RunStep, target: ResultTarget, result: ResultDraft | null, fetcher?: typeof fetch): Promise<string | null> {
  if (!result) {
    return null;
  }

  const { taskId, pbiId, agent } = target;
  const committed = await commitRunOutputs(powerloomUrl, target.runId, step, [{ kind: "result", payload: { taskId, pbiId, agent, status: result.status, body: result.body, data: result.data ?? null, evidence: result.evidence.length > 0 ? result.evidence : null } }], fetcher);

  return committed.lines[0] ?? null;
}
