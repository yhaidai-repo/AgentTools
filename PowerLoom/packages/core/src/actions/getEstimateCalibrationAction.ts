import { z } from "zod";
import { estimateCalibration } from "../estimates/estimateCalibration";
import type { Action } from "../models/Action";
import type { EstimateCalibration } from "../models/EstimateCalibration";
import { vaultInput } from "./inputs";

const input = z.object({ vault: vaultInput });

type EstimateCalibrationInput = z.infer<typeof input>;

// The dashboard's Estimate accuracy section.
export const getEstimateCalibrationAction: Action<EstimateCalibrationInput, EstimateCalibration> = {
  name: "estimates.calibration",
  effect: "read",
  description: "How accurate a vault's estimates were, from finished work: actual hours / estimated hours as the median (p50), the 80th percentile (p80) and the count, for each stage's agent time and for the user's total time. calibrated is false below 10 data points: don't correct an estimate by such a ratio.",
  input,
  async run(context, input) {
    return { ok: true, value: await estimateCalibration(context.db, input.vault) };
  },
};
