import type { CalibrationFigures } from "./CalibrationFigures";
import type { StageCalibration } from "./StageCalibration";

export interface EstimateCalibration {
  /** Agent time, every stage in the order work goes through them. */
  stages: StageCalibration[];
  /** The user's own time over all stages of a piece of work. */
  userTotal: CalibrationFigures;
}
