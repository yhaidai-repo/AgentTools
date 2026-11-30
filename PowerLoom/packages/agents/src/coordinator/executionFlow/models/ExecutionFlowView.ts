import type { ExecutionReview } from "../../reviews/models/ExecutionReview";
import type { ExecutionFlowBudget } from "./ExecutionFlowBudget";
import type { ExecutionFlowNode } from "./ExecutionFlowNode";

/** Everything the Coordinator's <execution-flow> block says, read once for one run. */
export interface ExecutionFlowView {
  executionId: string;
  flowName: string;
  approval: "ask" | "auto";
  nodes: ExecutionFlowNode[];
  reviews: ExecutionReview[];
  budget: ExecutionFlowBudget;
}
