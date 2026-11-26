import type { FlowWorkerTarget } from "@powerloom/core/src/models/FlowWorkerTarget";
import type { CoordinationWorkerStatus } from "./CoordinationWorkerStatus";

// One line of the execution page's worker list: a live agent session, a worker's task or an open approval question.
export interface CoordinationWorker {
  /** Unique in the list. */
  key: string;
  agent: string;
  status: CoordinationWorkerStatus;
  /** The worker's latest run, its task or the approval question. */
  href: string;
  label: string;
  /** What Cancel ends; null for a session that isn't running, a closed task and an approval question. */
  cancel: FlowWorkerTarget | null;
}
