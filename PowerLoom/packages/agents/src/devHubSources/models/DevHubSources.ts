import type { AgentDeps } from "../../models/AgentDeps";
import type { DevHubAccess } from "../../models/DevHubAccess";
import type { OutsideAccessContext } from "../../models/OutsideAccessContext";
import type { SourcesImport } from "./SourcesImport";
import type { SourcesPlan } from "./SourcesPlan";
import type { UnpushedBranch } from "./UnpushedBranch";

// What start_stack needs to build a branch the runner alone has: the plan (before the lease) and the import (after it). A seam for tests.
export interface DevHubSources {
  plan(deps: AgentDeps, access: DevHubAccess, context: OutsideAccessContext, branch: string | undefined, readsPcCheckouts?: boolean): Promise<SourcesPlan>;
  import(deps: AgentDeps, access: DevHubAccess, branches: UnpushedBranch[]): Promise<SourcesImport>;
}
