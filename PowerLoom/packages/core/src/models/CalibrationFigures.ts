// Actual / estimate over the finished work that had both: 1 is on target, above it the work took longer.
export interface CalibrationFigures {
  /** The pieces of finished work compared. */
  count: number;
  /** The median ratio; null without data. */
  p50: number | null;
  /** 80% of the work stayed within this ratio; null without data. */
  p80: number | null;
  /** False while there are too few data points to plan with. */
  calibrated: boolean;
}
