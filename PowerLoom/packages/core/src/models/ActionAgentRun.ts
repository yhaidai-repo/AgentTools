import type { AgentDefinition } from "@agenttools/config";
import type { localItem } from "@powerloom/db";
import type { OutsideAccessContext } from "./OutsideAccessContext";
import type { OutsideAccessServices } from "./OutsideAccessServices";
import type { ReadLogHook } from "./ReadLogHook";
import type { RunStep } from "./RunStep";

// The agent run an action is called in, with what an action needs of it; a person's call and a chat's have none.
export interface ActionAgentRun {
  agent: AgentDefinition;
  task: typeof localItem.$inferSelect;
  runId: number;
  /** The first run of the unfinished commit this run continues; its own id when it continues none. */
  rootRunId: number;
  /** Where a write of the run is journaled under `key`: a continued run that sends the key again writes nothing twice. */
  stepOf(key: string): RunStep;
  /** Who is reading, for the data access log. */
  access: OutsideAccessContext;
  outside: OutsideAccessServices;
  reads: ReadLogHook;
}
