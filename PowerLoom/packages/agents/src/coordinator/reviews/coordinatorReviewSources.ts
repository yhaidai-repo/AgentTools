import type { ActionAgentRun } from "@powerloom/core";
import { FIX_TASK_TYPE } from "../../fix/fixTaskType";
import type { FlowWorkers } from "../../flowWorkers/FlowWorkers";
import type { AgentDeps } from "../../models/AgentDeps";
import type { ItemRow } from "../../models/ItemRow";
import { runActionContext } from "../../runActionContext";
import type { CoordinatorReviewSources } from "./models/CoordinatorReviewSources";

/** What the review tools of a Coordinator's run work with: its task's PBI and vault, its action calls (with the usage records review_get reads) and its workers. */
export function coordinatorReviewSourcesOf(deps: AgentDeps, run: ActionAgentRun, task: ItemRow, runId: number, flowWorkers: FlowWorkers | null): CoordinatorReviewSources {
  return {
    db: deps.db,
    task: { pbiId: task.pbiId, vault: task.vault },
    actionContext: { ...runActionContext(deps, run, task.vault), usage: deps.usageStore },
    records: { powerloomUrl: deps.powerloomUrl, runId },
    flowWorkers,
    fixAgentId: async () => (await deps.config.list()).find((agent) => agent.enabled && agent.handles.includes(FIX_TASK_TYPE))?.id ?? null,
  };
}
