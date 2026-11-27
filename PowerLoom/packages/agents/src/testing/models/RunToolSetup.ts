import type { AgentDefinition } from "@agenttools/config";
import type { ReadLog } from "../../evidence/ReadLog";
import type { ItemRow } from "../../models/ItemRow";

// What a test's run tool differs in from the default run.
export interface RunToolSetup {
  deps?: any;
  agent?: AgentDefinition;
  task?: ItemRow;
  runId?: number;
  log?: ReadLog;
}
