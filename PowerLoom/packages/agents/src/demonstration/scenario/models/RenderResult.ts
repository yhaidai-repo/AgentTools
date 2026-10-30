import type { GuideGateStep } from "@powerloom/core";
import type { EndStateProbe } from "./EndStateProbe";
import type { RenderedShot } from "./RenderedShot";

// A scenario's run in the browser: its screenshots and planned frames, each step's outcome, the final page, and any
// problem outside the steps (opening the case, the fixed setup, the final screenshot).
export interface RenderResult {
  shots: RenderedShot[];
  steps: GuideGateStep[];
  endState: EndStateProbe | null;
  problems: string[];
}
