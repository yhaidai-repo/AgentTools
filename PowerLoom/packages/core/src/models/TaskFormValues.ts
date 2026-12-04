import type { ApprovalMode } from "./ApprovalMode";
import type { TestSuiteFormValues } from "./TestSuiteFormValues";

// What the task form starts with (user decision 2026-10-14): a task type, one short instruction, and what it
// works on (a PBI, or the repos of research without one). With a cron it is a schedule by task type; `scheduleId` is
// set when one is edited. `approval` is a task's run config approval, ask when left out.
export interface TaskFormValues {
  guideInputs?: Record<string, string>;
  type: string;
  title: string;
  description: string;
  pbi: string;
  /** The title of that PBI, for a saved schedule: the form shows it beside the id. */
  pbiTitle?: string;
  repos: string[];
  scheduleId: number | null;
  cron: string;
  enabled: boolean;
  approval?: ApprovalMode;
  /** The model chosen in the Model select; empty or left out: the agent's own. */
  model?: string;
  /** The PC checkout typed in; empty or left out: none. */
  pcCheckout?: string;
  /** The test suite fields as typed, for a refused form; left out, the description's own test-suite block fills them. */
  suite?: TestSuiteFormValues;
}
