import type { CleanupReport } from "@powerloom/core";
import type { ActionResult } from "./ActionResult";

// The Settings page's Preview: the line under the form, and the list of what a cleanup would take (null when it failed).
export interface CleanupPreviewState extends ActionResult {
  report: CleanupReport | null;
}
