import type { EstimateStage } from "@powerloom/db";

// One stage of an estimate as its readers list it, e.g. "implement: 2 h agent / 0.5 h you".
export function estimateStageLine(stage: EstimateStage): string {
  return `${stage.stage}: ${stage.agentHours} h agent / ${stage.userHours} h you`;
}
