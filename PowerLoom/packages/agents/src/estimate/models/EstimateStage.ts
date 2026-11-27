import type { EstimateStage as StoredEstimateStage } from "@powerloom/db";
import type { ESTIMATE_STAGES } from "../estimateTool";

// One stage still ahead: the agent's hours in it and the user's own.
export interface EstimateStage extends StoredEstimateStage {
  stage: (typeof ESTIMATE_STAGES)[number];
}
