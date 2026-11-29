import type { RanStep } from "./RanStep";
import type { RestoreStep } from "./RestoreStep";

export type RunStep = (step: RestoreStep) => Promise<RanStep>;
