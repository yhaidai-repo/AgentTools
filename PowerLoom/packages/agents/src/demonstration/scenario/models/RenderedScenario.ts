import type { GuideGateReport } from "@powerloom/core";
import type { Raster } from "../../media/models/Raster";
import type { RenderResult } from "./RenderResult";

// One render's verdict and what survives it: the GIF only when the gate passed, and the last screenshot for the agent.
export interface RenderedScenario {
  report: GuideGateReport;
  gif: Buffer | null;
  lastShot: Raster | null;
  render: RenderResult;
}
