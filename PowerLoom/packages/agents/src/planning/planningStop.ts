import type { WorkStop } from "../work/models/WorkStop";
import { isBlockingQuestion } from "../work/workStop";

// A planning run that asked a blocking question plans no further: the plan waits for the answer.
export const PLANNING_STOP: WorkStop = {
  step: "plan-phase",
  endsWork: isBlockingQuestion,
  reason: "this run asked a blocking question, so the plan waits for its answer. Ask any other question the plan depends on, then end with write_result, status blocked, naming the questions.",
};
