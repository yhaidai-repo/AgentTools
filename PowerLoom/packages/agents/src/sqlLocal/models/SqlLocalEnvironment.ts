import type { AgentDeps } from "../../models/AgentDeps";
import type { OutsideAccessContext } from "../../models/OutsideAccessContext";
import type { SandboxAccess } from "../../sandbox/models/SandboxAccess";
import type { SqlLocalOptions } from "./SqlLocalOptions";

// Everything one sql_local_* tool call works with.
export interface SqlLocalEnvironment {
  deps: AgentDeps;
  access: SandboxAccess;
  context: OutsideAccessContext;
  options: SqlLocalOptions;
}
