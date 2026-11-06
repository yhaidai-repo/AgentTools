import { pbiEstimate, taskEstimate, type PowerLoomDb } from "@powerloom/db";
import type { EstimateDraft } from "./models/EstimateDraft";
import { addRunOutputs } from "../tasks/runOutputs";

type EstimateTarget = { pbiId: number | null; taskId: string; runId: number; agent: string };
type EstimateColumns = ReturnType<typeof estimateColumns>;

// Writes the run's estimate, when it recorded one, as a new row: earlier estimates stay as history. A task with a PBI
// estimates the PBI; one without estimates the task.
export async function commitEstimate(db: PowerLoomDb, target: EstimateTarget, estimate: EstimateDraft | null): Promise<void> {
  if (!estimate) {
    return;
  }

  const columns = estimateColumns(target, estimate);

  if (target.pbiId === null) {
    await insertTaskEstimate(db, target.taskId, columns);

    return;
  }

  await insertPbiEstimate(db, target.pbiId, columns);
}

async function insertPbiEstimate(db: PowerLoomDb, pbiId: number, columns: EstimateColumns): Promise<void> {
  await db.insert(pbiEstimate).values({ pbiId, ...columns });
  await addRunOutputs(db, columns.runId, [`PBI-${pbiId} estimate`]);
}

async function insertTaskEstimate(db: PowerLoomDb, taskId: string, columns: EstimateColumns): Promise<void> {
  await db.insert(taskEstimate).values({ taskId, ...columns });
  await addRunOutputs(db, columns.runId, [`${taskId} estimate`]);
}

function estimateColumns(target: EstimateTarget, estimate: EstimateDraft) {
  return {
    runId: target.runId,
    agent: target.agent,
    humanHours: String(estimate.humanHours),
    agentHours: String(estimate.agentHours),
    complexity: estimate.complexity,
    confidence: estimate.confidence,
    basis: estimate.basis,
  };
}
