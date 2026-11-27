import { commitRunOutputs } from "../outputs/commitRunOutputs";
import type { RunStep } from "../outputs/models/RunStep";
import type { EstimateDraft } from "./models/EstimateDraft";

type EstimateTarget = { pbiId: number | null; taskId: string; runId: number; agent: string };

// Writes the run's estimate, when it recorded one, as a new row: earlier estimates stay as history. A task with a PBI
// estimates the PBI; one without estimates the task. PowerLoom writes it and adds its line to the run's outputs.
export async function commitEstimate(powerloomUrl: string, step: RunStep, target: EstimateTarget, estimate: EstimateDraft | null, fetcher?: typeof fetch): Promise<void> {
  if (!estimate) {
    return;
  }

  await commitRunOutputs(powerloomUrl, target.runId, step, [estimateOutput(target, estimate)], fetcher);
}

function estimateOutput(target: EstimateTarget, estimate: EstimateDraft) {
  const { pbiId, taskId, agent } = target;

  return { kind: "estimate", payload: { pbiId, taskId, agent, humanHours: estimate.humanHours, agentHours: estimate.agentHours, userHours: estimate.userHours, stages: estimate.stages, complexity: estimate.complexity, confidence: estimate.confidence, basis: estimate.basis } };
}
