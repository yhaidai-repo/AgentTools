import { sql } from "drizzle-orm";
import type { CalibrationFigures } from "../models/CalibrationFigures";
import type { RatioRow } from "../models/RatioRow";

// Below this many data points a percentile says too little to plan with (evidence-based scheduling).
export const MIN_CALIBRATION_POINTS = 10;

// The columns of a RatioRow, aggregated over rows that have a `ratio` (actual / estimate).
export const RATIO_COLUMNS = sql`count(*)::int as count, percentile_cont(0.5) within group (order by ratio) as p50,
  percentile_cont(0.8) within group (order by ratio) as p80`;

// A stage nothing was measured for has no row.
export function figuresOf(row: RatioRow | undefined): CalibrationFigures {
  const count = row?.count ?? 0;

  return { count, p50: row?.p50 ?? null, p80: row?.p80 ?? null, calibrated: count >= MIN_CALIBRATION_POINTS };
}
