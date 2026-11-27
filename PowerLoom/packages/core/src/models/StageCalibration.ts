import type { ESTIMATE_STAGES } from "../estimates/estimateStages";
import type { CalibrationFigures } from "./CalibrationFigures";

// The accuracy of one stage's agent-hour estimates.
export interface StageCalibration extends CalibrationFigures {
  stage: (typeof ESTIMATE_STAGES)[number];
}
