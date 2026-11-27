import type { EstimateCalibration } from "./EstimateCalibration";
import type { WorkScheduleLock } from "./WorkScheduleLock";

/** What a forecast takes besides what PowerLoom stores: how accurate past estimates were, and the locks asked for. */
export interface WorkScheduleRequest extends EstimateCalibration {
  locks: WorkScheduleLock[] | null;
}
