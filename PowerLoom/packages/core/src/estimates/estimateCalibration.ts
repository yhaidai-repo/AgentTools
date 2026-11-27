import type { PowerLoomDb } from "@powerloom/db";
import type { EstimateCalibration } from "../models/EstimateCalibration";
import { ESTIMATE_STAGES } from "./estimateStages";
import { figuresOf } from "./ratioFigures";
import { loadStageRatios } from "./stageRatios";
import { loadUserRatios } from "./userRatios";

// How accurate a vault's estimates were, as actual / estimate: every stage's agent time and the user's total time.
export async function estimateCalibration(db: PowerLoomDb, vault: string): Promise<EstimateCalibration> {
  const [stageRows, userRow] = await Promise.all([loadStageRatios(db, vault), loadUserRatios(db, vault)]);
  const stages = ESTIMATE_STAGES.map((stage) => ({ stage, ...figuresOf(stageRows.find((row) => row.stage === stage)) }));

  return { stages, userTotal: figuresOf(userRow) };
}
