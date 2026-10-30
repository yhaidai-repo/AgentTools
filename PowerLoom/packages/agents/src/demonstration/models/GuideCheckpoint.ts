import type { GuideGateReport, GuideImage, GuideReport } from "@powerloom/core";

// What survives a timeout on the task: the approved media, the latest report and every rendered scenario's latest
// quality-gate report (missing on checkpoints from before scenarios), for this exact guide input.
export interface GuideCheckpoint {
  requestHash: string;
  images: GuideImage[];
  report: GuideReport | null;
  gateReports?: GuideGateReport[];
}
