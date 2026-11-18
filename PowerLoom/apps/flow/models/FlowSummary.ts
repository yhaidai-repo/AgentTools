import type { RunningExecution } from "./RunningExecution";

/** A flow as the Flows list shows it: its name, the one line about what it is for (empty for none) and the execution that runs now. */
export interface FlowSummary {
  id: string;
  name: string;
  description: string;
  /** The running execution with its pill (waits for you, blocked or running); null while none runs. */
  running: RunningExecution | null;
}
