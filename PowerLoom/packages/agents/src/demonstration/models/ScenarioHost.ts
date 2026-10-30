import type { GuideGateReport, GuideRequest } from "@powerloom/core";
import type { GuideMediaHost } from "./GuideMediaHost";

// What render_demonstration_gif needs from the Demonstration writer besides media: the task's input (origins, start
// cookies) and a place to keep every gate report, passed or not.
export interface ScenarioHost extends GuideMediaHost {
  readonly guideRequest: GuideRequest | null;
  recordGate(report: GuideGateReport): Promise<void>;
}
