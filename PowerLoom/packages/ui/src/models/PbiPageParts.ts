import type { ReactNode } from "react";

// What a PBI's page takes from the app that shows it besides its actions and links: the pieces only that app has, and the file
// types its upload field accepts.
export interface PbiPageParts {
  /** The upload field's accept attribute. */
  accept: string;
  /** Beside Start: "Continue with <agent>". */
  continueAction?: ReactNode;
  /** The app's run watcher, which refreshes the page once when a run starts or ends. */
  watch?: ReactNode;
  /** The app's own panels at the top of the Agents tab's side column (Flow's Executions). */
  agentsSide?: ReactNode;
}
