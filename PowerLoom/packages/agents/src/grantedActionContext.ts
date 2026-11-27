import type { ActionContext } from "@powerloom/core";
import { agentActionContext } from "./actionTool";
import type { AgentDeps } from "./models/AgentDeps";

/** What a grant's own action tools run with, in a run and in a chat: the caller's vault and what the grant lets it read.
 *  Those actions read no backlog, so none is mounted. */
export function grantedActionContext(deps: AgentDeps, vault: string, granted: Pick<ActionContext, "sql" | "testCases">): ActionContext {
  return { ...agentActionContext(deps.db, "", vault), ...granted };
}
